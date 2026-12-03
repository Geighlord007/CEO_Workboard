import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LlmError, chatJson, chatWithTools, type ChatMessage, type ChatToolDef } from "../lib/llm";
import { env } from "../lib/env";

/**
 * 模型调用层测试。所有网络请求都被替换成本地假服务：不联网、不花钱、不带出数据。
 * 覆盖：正常调用、参数降级、超时、上游故障、未配置、工具调用与文本 JSON 降级。
 */

const savedLlm = { ...env.llm };

type Recorded = { url: string; headers: Record<string, string>; body: Record<string, unknown>; signal: AbortSignal | undefined };

function configure(model = "test-model") {
  env.llm.baseUrl = "https://llm.example/v1/";
  env.llm.apiKey = "test-key";
  env.llm.model = model;
}

function unconfigure() {
  env.llm.baseUrl = "";
  env.llm.apiKey = "";
  env.llm.model = "";
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function textResponse(text: string, status: number) {
  return new Response(text, { status, headers: { "content-type": "text/plain" } });
}

const answer = (content: string) => jsonResponse({ choices: [{ message: { content } }] });

/** 用假服务替换全局 fetch，并记录每一次请求 */
function stubFetch(respond: (call: Recorded, index: number) => Response | Promise<Response>): Recorded[] {
  const calls: Recorded[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string | URL | Request, init?: RequestInit) => {
      const call: Recorded = {
        url: String(url),
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
        signal: (init?.signal as AbortSignal | undefined) ?? undefined,
      };
      calls.push(call);
      return Promise.resolve(respond(call, calls.length - 1));
    }),
  );
  return calls;
}

const messages = (system: string, user: string) => [
  { role: "system", content: system },
  { role: "user", content: user },
];

const TOOLS: ChatToolDef[] = [
  { type: "function", function: { name: "search_workspace", description: "检索全库", parameters: { type: "object", properties: {} } } },
];

beforeEach(() => configure());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Object.assign(env.llm, savedLlm);
});

describe("chatJson（单次调用，要求返回 JSON）", () => {
  it("正常返回去除首尾空白后的内容", async () => {
    stubFetch(() => answer("  {\"intents\":[]}  "));
    await expect(chatJson({ system: "系统", user: "用户" })).resolves.toBe("{\"intents\":[]}");
  });

  it("带上 JSON 模式、低温度和鉴权头，地址末尾的斜杠会被处理掉", async () => {
    const calls = stubFetch(() => answer("{}"));
    await chatJson({ system: "系统", user: "用户" });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://llm.example/v1/chat/completions");
    expect(calls[0].headers.authorization).toBe("Bearer test-key");
    expect(calls[0].body.model).toBe("test-model");
    expect(calls[0].body.temperature).toBe(0.1);
    expect(calls[0].body.response_format).toEqual({ type: "json_object" });
    expect(calls[0].body.max_tokens).toBe(8192);
    expect(calls[0].body.messages).toEqual(messages("系统", "用户"));
  });

  it("DeepSeek v4 系列会显式关闭思考", async () => {
    configure("deepseek-v4-flash");
    const calls = stubFetch(() => answer("{}"));
    await chatJson({ system: "系统", user: "用户" });
    expect(calls[0].body.thinking).toEqual({ type: "disabled" });
  });

  it("其他模型不带思考开关", async () => {
    configure("some-other-model");
    const calls = stubFetch(() => answer("{}"));
    await chatJson({ system: "系统", user: "用户" });
    expect(calls[0].body).not.toHaveProperty("thinking");
  });

  it("上游不支持这些参数（4xx）时，去掉参数重试一次", async () => {
    const calls = stubFetch((_call, index) => (index === 0 ? textResponse('{"error":"unknown parameter"}', 400) : answer("{\"intents\":[]}")));
    await expect(chatJson({ system: "系统", user: "用户" })).resolves.toBe("{\"intents\":[]}");
    expect(calls).toHaveLength(2);
    expect(calls[1].body).not.toHaveProperty("temperature");
    expect(calls[1].body).not.toHaveProperty("response_format");
    expect(calls[1].body.messages).toEqual(messages("系统", "用户"));
  });

  it("上游故障（5xx）不重试，直接报错并带状态码", async () => {
    const calls = stubFetch(() => textResponse("server error", 500));
    const outcome = chatJson({ system: "系统", user: "用户" }).catch((e: unknown) => e);
    const err = (await outcome) as LlmError;
    expect(err).toBeInstanceOf(LlmError);
    expect(err.status).toBe(500);
    expect(err.message).toContain("HTTP 500");
    expect(calls).toHaveLength(1);
  });

  it("降级后仍然失败时，报第二次的错", async () => {
    const calls = stubFetch(() => textResponse("Insufficient Balance", 402));
    await expect(chatJson({ system: "系统", user: "用户" })).rejects.toThrow(/HTTP 402：Insufficient Balance/);
    expect(calls).toHaveLength(2);
  });

  it("上游报错原文只保留前 200 个字符", async () => {
    const long = "x".repeat(500);
    stubFetch(() => textResponse(long, 500));
    const err = (await chatJson({ system: "系统", user: "用户" }).catch((e: unknown) => e)) as LlmError;
    expect(err.message).not.toContain("x".repeat(201));
  });

  it("超过 45 秒没有响应就放弃", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("This operation was aborted", "AbortError")));
        }),
      ),
    );
    const outcome = chatJson({ system: "系统", user: "用户" }).then(
      () => "resolved",
      (e: Error) => `rejected: ${e.name}`,
    );
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await outcome).toBe("rejected: AbortError");
  });

  it("未配置模型时给出明确提示，且不发出任何请求", async () => {
    unconfigure();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await expect(chatJson({ system: "系统", user: "用户" })).rejects.toThrow(/LLM 未配置/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("chatWithTools（多轮工具调用）", () => {
  const conversation: ChatMessage[] = [
    { role: "system", content: "系统提示" },
    { role: "user", content: "查一下北科生物" },
    { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "search_workspace", arguments: "{}" } }] },
    { role: "tool", tool_call_id: "c1", content: "{\"ok\":true}" },
  ];

  it("正常返回模型发起的工具调用", async () => {
    const toolCalls = [{ id: "t1", type: "function" as const, function: { name: "search_workspace", arguments: "{\"query\":\"北科\"}" } }];
    const calls = stubFetch(() => jsonResponse({ choices: [{ message: { content: "", tool_calls: toolCalls } }] }));
    const res = await chatWithTools({ messages: conversation, tools: TOOLS });
    expect(res.toolCalls).toEqual(toolCalls);
    expect(res.content).toBe("");
    expect(res.usedFallbackJsonMode).toBeFalsy();
    expect(calls[0].body.tools).toEqual(TOOLS);
    expect(calls[0].body.tool_choice).toBe("auto");
    expect(calls[0].body.temperature).toBe(0.2);
    expect(calls[0].body.max_tokens).toBe(4096);
    expect(calls[0].body.messages).toEqual(conversation);
  });

  it("上游不支持工具调用（4xx）时，降级成文本 JSON 模式", async () => {
    const calls = stubFetch((_call, index) => (index === 0 ? textResponse("tools not supported", 400) : answer("{\"reply\":\"好了\"}")));
    const res = await chatWithTools({ messages: conversation, tools: TOOLS });
    expect(res.usedFallbackJsonMode).toBe(true);
    expect(res.content).toBe("{\"reply\":\"好了\"}");
    expect(calls).toHaveLength(2);
    const second = calls[1].body.messages as ChatMessage[];
    expect(calls[1].body).not.toHaveProperty("tools");
    expect(calls[1].body).not.toHaveProperty("tool_choice");
    // 系统提示里追加降级规则和工具清单
    expect(second[0].role).toBe("system");
    expect(second[0].content).toContain("[工具调用降级规则]");
    expect(second[0].content).toContain("search_workspace: 检索全库");
    // 工具结果角色改成 user，避免上游再因 tool 角色报错
    expect(second.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(second[3].content).toContain("\"ok\":true");
  });

  it("上游故障（5xx）不降级，直接报错", async () => {
    const calls = stubFetch(() => textResponse("server error", 503));
    await expect(chatWithTools({ messages: conversation, tools: TOOLS })).rejects.toThrow(/HTTP 503/);
    expect(calls).toHaveLength(1);
  });

  it("未配置模型时给出明确提示", async () => {
    unconfigure();
    await expect(chatWithTools({ messages: conversation, tools: TOOLS })).rejects.toThrow(/LLM 未配置/);
  });
});
