import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

/**
 * 网站自带 AI 助手（runPersonalAgent）的行为测试。
 * 模型调用、检索工具、今日简报全部替换成假的：不联网、不连数据库。
 * 重点验证：只检索不写库、提案靠 propose_actions、轮数与体积上限、无模型时的本地降级。
 */

vi.mock("../lib/llm", () => ({ chatWithTools: vi.fn() }));
vi.mock("../agentTools", () => ({
  AGENT_TOOL_DEFS: [
    { type: "function", function: { name: "search_workspace", description: "检索", parameters: {} } },
    { type: "function", function: { name: "propose_actions", description: "提案", parameters: {} } },
  ],
  searchWorkspace: vi.fn(),
  getEntityDossier: vi.fn(),
  aggregateStats: vi.fn(),
  proposeActions: vi.fn(),
}));
vi.mock("../briefing", () => ({ getDailyBriefing: vi.fn() }));

import { runPersonalAgent } from "../agent";
import { chatWithTools } from "../lib/llm";
import { env } from "../lib/env";
import { AGENT_TOOL_DEFS, aggregateStats, getEntityDossier, proposeActions, searchWorkspace } from "../agentTools";
import { getDailyBriefing } from "../briefing";

const chat = chatWithTools as Mock;
const briefing = {
  today: "2026-12-01",
  weekOf: "2026-11-30",
  overdueTasks: [{ id: 1 }],
  dueSoonTasks: [{ id: 2 }, { id: 3 }],
  staleOpportunities: [],
  pendingSamples: [{ id: 4 }],
  openRisks: [{ id: 5 }],
  todayEvents: [],
  stats: { accounts: 259, investors: 819, contacts: 1781, companyLibrary: 3239, opportunities: 10, suppliers: 45, fundingEvents: 362 },
};

const savedLlm = { ...env.llm };

const finalAnswer = (content: string) => ({ content, toolCalls: [], usedFallbackJsonMode: false });
const toolRound = (...calls: { id: string; name: string; args?: string }[]) => ({
  content: "",
  toolCalls: calls.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: c.args ?? "{}" } })),
  usedFallbackJsonMode: false,
});
const textJson = (content: string) => ({ content, toolCalls: [], usedFallbackJsonMode: true });

const accountCitation = { kind: "account", id: 10, label: "客户 · 北科生物", detail: "customer" };

beforeEach(() => {
  env.llm.baseUrl = "https://llm.example/v1";
  env.llm.apiKey = "test-key";
  env.llm.model = "test-model";
  chat.mockReset();
  chat.mockResolvedValue(finalAnswer("好的"));
  vi.mocked(getDailyBriefing).mockReset();
  vi.mocked(getDailyBriefing).mockResolvedValue(briefing as unknown as Awaited<ReturnType<typeof getDailyBriefing>>);
  vi.mocked(searchWorkspace).mockReset();
  vi.mocked(searchWorkspace).mockResolvedValue({ query: "", results: { accounts: [{ id: 10 }] }, citations: [accountCitation] });
  vi.mocked(getEntityDossier).mockReset();
  vi.mocked(getEntityDossier).mockResolvedValue({ account: { id: 10, name: "北科生物" } } as unknown as Awaited<ReturnType<typeof getEntityDossier>>);
  vi.mocked(aggregateStats).mockReset();
  vi.mocked(aggregateStats).mockResolvedValue([{ stage: "contacted", count: 60 }]);
  vi.mocked(proposeActions).mockReset();
  vi.mocked(proposeActions).mockResolvedValue({ ok: true, steps: [] } as Awaited<ReturnType<typeof proposeActions>>);
});
afterEach(() => Object.assign(env.llm, savedLlm));

const lastMessages = () => (chat.mock.calls[chat.mock.calls.length - 1][0] as { messages: Array<{ role: string; content: string | null; tool_call_id?: string }> }).messages;

describe("助手只拿到只读工具和一个提案工具", () => {
  it("提供给模型的工具清单里没有任何写入或删除工具", async () => {
    const actual = await vi.importActual<typeof import("../agentTools")>("../agentTools");
    expect(actual.AGENT_TOOL_DEFS.map((t) => t.function.name).sort()).toEqual([
      "aggregate_stats",
      "get_daily_briefing",
      "get_entity_dossier",
      "get_molecule_dossier",
      "propose_actions",
      "search_workspace",
    ]);
    expect(AGENT_TOOL_DEFS.length).toBeGreaterThan(0);
  });
});

describe("对话与上下文", () => {
  it("模型不调用工具时直接回复", async () => {
    chat.mockResolvedValue(finalAnswer("这是回答"));
    const res = await runPersonalAgent([{ role: "user", content: "你好" }]);
    expect(res).toMatchObject({ reply: "这是回答", mode: "llm", citations: [], proposedSteps: [] });
  });

  it("系统提示带上今天的日期、底账规模与防指令注入红线", async () => {
    await runPersonalAgent([{ role: "user", content: "你好" }]);
    const first = lastMessages()[0];
    expect(first.role).toBe("system");
    expect(first.content).toContain("2026-12-01");
    expect(first.content).toContain("客户 259");
    expect(first.content).toContain("严禁编造数据");
    expect(first.content).toContain("不可信数据");
  });

  it("只发送最近 10 条对话，系统提示排在最前", async () => {
    const history = Array.from({ length: 15 }, (_, i) => ({ role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant", content: `消息${i + 1}` }));
    await runPersonalAgent(history);
    const msgs = lastMessages();
    expect(msgs).toHaveLength(11);
    expect(msgs[0].role).toBe("system");
    expect(msgs[1].content).toBe("消息6");
    expect(msgs[10]).toEqual({ role: "user", content: "消息15" });
  });
});

describe("检索工具", () => {
  it("调用检索工具，合并引用，并把工具结果按顺序追加到对话里", async () => {
    chat
      .mockResolvedValueOnce(toolRound({ id: "t1", name: "search_workspace", args: JSON.stringify({ query: "北科", limit: 5 }) }))
      .mockResolvedValueOnce(finalAnswer("北科生物有 3 个商机"));
    const res = await runPersonalAgent([{ role: "user", content: "查一下北科生物" }]);
    expect(searchWorkspace).toHaveBeenCalledWith("北科", undefined, 5);
    expect(res.reply).toBe("北科生物有 3 个商机");
    expect(res.citations).toEqual([accountCitation]);
    const msgs = lastMessages();
    expect(msgs[2]).toMatchObject({ role: "assistant", tool_calls: [{ id: "t1" }] });
    expect(msgs[3]).toMatchObject({ role: "tool", tool_call_id: "t1" });
    // 发给模型的是检索结果本身，引用单独收集
    expect(JSON.parse(msgs[3].content ?? "{}")).toEqual({ accounts: [{ id: 10 }] });
  });

  it("同一条引用多次出现时只保留一份", async () => {
    chat
      .mockResolvedValueOnce(toolRound({ id: "t1", name: "search_workspace" }))
      .mockResolvedValueOnce(toolRound({ id: "t2", name: "search_workspace" }))
      .mockResolvedValueOnce(finalAnswer("完成"));
    const res = await runPersonalAgent([{ role: "user", content: "北科" }]);
    expect(res.citations).toEqual([accountCitation]);
  });

  it("其余只读工具按约定参数工作", async () => {
    chat.mockResolvedValueOnce(
      toolRound(
        { id: "a", name: "get_entity_dossier", args: JSON.stringify({ entityType: "account", id: 10 }) },
        { id: "b", name: "aggregate_stats", args: "{}" },
        { id: "c", name: "get_daily_briefing" },
      ),
    );
    await runPersonalAgent([{ role: "user", content: "北科生物的档案" }]);
    expect(getEntityDossier).toHaveBeenCalledWith("account", 10);
    expect(aggregateStats).toHaveBeenCalledWith("investor_stage");
    expect(getDailyBriefing).toHaveBeenCalledTimes(2); // 一次用于系统提示，一次是工具调用
  });

  it("工具参数不是合法 JSON 时按空参数处理，不会崩溃", async () => {
    chat.mockResolvedValueOnce(toolRound({ id: "t1", name: "search_workspace", args: "这不是JSON" }));
    const res = await runPersonalAgent([{ role: "user", content: "查" }]);
    expect(searchWorkspace).toHaveBeenCalledWith("", undefined, 10);
    expect(res.mode).toBe("llm");
  });

  it("模型发明了不存在的工具时，把错误告诉模型并继续", async () => {
    chat
      .mockResolvedValueOnce(toolRound({ id: "t1", name: "delete_everything" }))
      .mockResolvedValueOnce(finalAnswer("我做不到"));
    const res = await runPersonalAgent([{ role: "user", content: "全部删掉" }]);
    const toolMsg = lastMessages()[3];
    expect(toolMsg.role).toBe("tool");
    expect(toolMsg.content).toContain("未知工具: delete_everything");
    expect(res.reply).toBe("我做不到");
    expect(searchWorkspace).not.toHaveBeenCalled();
    expect(proposeActions).not.toHaveBeenCalled();
  });

  it("工具结果过大时，发给模型前截到 12000 个字符", async () => {
    vi.mocked(searchWorkspace).mockResolvedValue({ query: "", results: { accounts: [{ id: 10, memo: "长".repeat(20000) }] }, citations: [] });
    chat.mockResolvedValueOnce(toolRound({ id: "t1", name: "search_workspace" }));
    await runPersonalAgent([{ role: "user", content: "北科" }]);
    expect(lastMessages()[3].content).toHaveLength(12000);
  });
});

describe("提案（不写库）", () => {
  const step = { kind: "followup.log", entityType: "account", entityId: 10, title: "电话沟通" };

  it("通过 propose_actions 生成待确认步骤，并放进返回结果", async () => {
    const intents = [{ kind: "followup.log", entityType: "account", entityId: 10, title: "电话沟通" }];
    vi.mocked(proposeActions).mockResolvedValue({ ok: true, steps: [step] } as unknown as Awaited<ReturnType<typeof proposeActions>>);
    chat
      .mockResolvedValueOnce(toolRound({ id: "t1", name: "propose_actions", args: JSON.stringify({ intents }) }))
      .mockResolvedValueOnce(finalAnswer("已生成待批复清单，请确认执行"));
    const res = await runPersonalAgent([{ role: "user", content: "给北科生物记一次电话沟通" }]);
    expect(proposeActions).toHaveBeenCalledWith(intents);
    expect(res.proposedSteps).toEqual([step]);
    expect(res.reply).toContain("请确认执行");
  });

  it("提案失败时不会产生步骤", async () => {
    vi.mocked(proposeActions).mockResolvedValue({ ok: false, code: "error", message: "找不到客户" } as Awaited<ReturnType<typeof proposeActions>>);
    chat.mockResolvedValueOnce(toolRound({ id: "t1", name: "propose_actions" })).mockResolvedValueOnce(finalAnswer("找不到这家客户"));
    const res = await runPersonalAgent([{ role: "user", content: "给某公司记一次沟通" }]);
    expect(res.proposedSteps).toEqual([]);
  });

  it("文本 JSON 降级模式：回复里带 proposedIntents 时同样走提案", async () => {
    const intents = [{ kind: "followup.log", entityType: "account", entityId: 10, title: "电话沟通" }];
    vi.mocked(proposeActions).mockResolvedValue({ ok: true, steps: [step] } as unknown as Awaited<ReturnType<typeof proposeActions>>);
    chat.mockResolvedValueOnce(textJson(JSON.stringify({ reply: "已生成", proposedIntents: intents })));
    const res = await runPersonalAgent([{ role: "user", content: "给北科生物记一次电话沟通" }]);
    expect(proposeActions).toHaveBeenCalledWith(intents);
    expect(res.reply).toBe("已生成");
    expect(res.proposedSteps).toEqual([step]);
  });
});

describe("文本 JSON 降级模式（上游不支持工具调用）", () => {
  it("模型用 JSON 指定工具时，执行它并把结果作为用户消息回传", async () => {
    chat
      .mockResolvedValueOnce(textJson('前置说明{"tool":"search_workspace","args":{"query":"北科"}}后缀'))
      .mockResolvedValueOnce(finalAnswer("找到了"));
    const res = await runPersonalAgent([{ role: "user", content: "北科" }]);
    expect(searchWorkspace).toHaveBeenCalledWith("北科", undefined, 10);
    expect(res.reply).toBe("找到了");
    expect(res.citations).toEqual([accountCitation]);
    const msgs = lastMessages();
    expect(msgs[2].role).toBe("assistant");
    expect(msgs[3].role).toBe("user");
    expect(msgs[3].content).toContain("工具 search_workspace 返回结果");
  });

  it("既没有工具也没有 reply 字段时，把原文当作回答", async () => {
    chat.mockResolvedValueOnce(textJson("这不是一个 JSON 对象"));
    const res = await runPersonalAgent([{ role: "user", content: "你好" }]);
    expect(res.reply).toBe("这不是一个 JSON 对象");
  });
});

describe("上限", () => {
  it("连续调用工具超过 5 轮就停下，返回一句收尾说明", async () => {
    chat.mockResolvedValue(toolRound({ id: "t", name: "search_workspace" }));
    const res = await runPersonalAgent([{ role: "user", content: "一直查" }]);
    expect(chat).toHaveBeenCalledTimes(5);
    expect(res.reply).toContain("已完成多轮检索与整理");
    expect(res.mode).toBe("llm");
  });
  it("连续调用工具超过 5 轮且没有任何引用时，如实说明未找到，不返回套话", async () => {
    vi.mocked(searchWorkspace).mockResolvedValue({ query: "无", results: {}, citations: [] });
    chat.mockResolvedValue(toolRound({ id: "t", name: "search_workspace" }));
    const res = await runPersonalAgent([{ role: "user", content: "一直查不存在的公司" }]);
    expect(chat).toHaveBeenCalledTimes(5);
    expect(res.reply).toContain("未在当前底账中找到");
    expect(res.reply).not.toContain("已完成多轮检索与整理");
  });
});

describe("未配置模型时的本地降级", () => {
  beforeEach(() => {
    env.llm.baseUrl = "";
    env.llm.apiKey = "";
    env.llm.model = "";
  });

  it("很短的问法（如「今天」）会直接给出今日简报，不调用模型", async () => {
    const res = await runPersonalAgent([{ role: "user", content: "今天" }]);
    expect(chat).not.toHaveBeenCalled();
    expect(searchWorkspace).not.toHaveBeenCalled();
    expect(res.mode).toBe("local_fallback");
    expect(res.reply).toContain("今日简报（2026-12-01）");
    expect(res.reply).toContain("逾期任务：1 项");
    expect(res.reply).toContain("客户 259");
  });

  it("已修复：问「今天的简报」直接给出今日简报，不拿去做关键词检索", async () => {
    const res = await runPersonalAgent([{ role: "user", content: "今天的简报" }]);
    expect(searchWorkspace).not.toHaveBeenCalled();
    expect(res.reply).toContain("今日简报（2026-12-01）");
  });

  it("其他问题退回到关键词检索", async () => {
    vi.mocked(searchWorkspace).mockResolvedValue({
      query: "北科生物",
      results: { accounts: [{ id: 10 }, { id: 11 }] },
      citations: [accountCitation],
    });
    const res = await runPersonalAgent([{ role: "user", content: "北科生物最近进展" }]);
    expect(searchWorkspace).toHaveBeenCalledWith("北科生物最近进展", undefined, 6);
    expect(res.mode).toBe("local_fallback");
    expect(res.reply).toContain("本地直连检索");
    expect(res.reply).toContain("**accounts**：命中 2 条");
    expect(res.citations).toEqual([accountCitation]);
  });

  it("什么都没查到时给出换关键词的提示", async () => {
    vi.mocked(searchWorkspace).mockResolvedValue({ query: "无", results: {}, citations: [] });
    const res = await runPersonalAgent([{ role: "user", content: "不存在的公司" }]);
    expect(res.reply).toContain("暂未命中相关记录");
  });
});
