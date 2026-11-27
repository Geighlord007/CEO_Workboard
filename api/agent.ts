/**
 * Personal Agent 多轮运行器（ReAct Tool Loop + 无 LLM 本地智能检索降级）
 */
import type { Step } from "@contracts/commands";
import { env } from "./lib/env";
import { chatWithTools, type ChatMessage } from "./lib/llm";
import { getDailyBriefing } from "./briefing";
import {
  AGENT_TOOL_DEFS,
  aggregateStats,
  getEntityDossier,
  proposeActions,
  searchWorkspace,
  type Citation,
} from "./agentTools";

export interface AgentChatInputMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AgentChatResponse {
  reply: string;
  citations: Citation[];
  proposedSteps: Step[];
  mode: "llm" | "local_fallback";
}

function buildAgentSystemPrompt(today: string, weekOf: string, statsSummary: string): string {
  return `你是合成生物初创公司总助的「AI 首席幕僚（Chief of Staff）」，直接服务总助与 CEO。
今天日期：${today}，本周起始（周一）：${weekOf}。
当前本地底账规模：${statsSummary}。

工作原则：
1. 任何涉及具体公司、人脉、投资人、供应商、融资事件或文件的问题，必须先调用工具检索或读档案，严禁编造数据或 ID。
2. 回答要简洁、结构化、先给结论再列依据；尽量引用查到的真实主体名和日期。
3. 当用户要记录沟通/跟进、修改阶段、新建任务/风险/日程时，必须先查清目标实体的真实 id，再调用 propose_actions 生成待确认步骤卡片（绝不直接改库，由总助在界面点确认）。
4. 仅当调用 propose_actions 后，才向用户说明“已生成待批复清单，请确认执行”。`;
}

function extractJsonToolDirective(text: string): { tool?: string; args?: Record<string, unknown>; reply?: string; proposedIntents?: unknown[] } | null {
  const s = text.indexOf("{");
  const e = text.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  try {
    return JSON.parse(text.slice(s, e + 1)) as { tool?: string; args?: Record<string, unknown>; reply?: string; proposedIntents?: unknown[] };
  } catch {
    return null;
  }
}

async function runToolByName(
  name: string,
  args: Record<string, unknown>,
  citations: Citation[],
  proposedSteps: Step[],
): Promise<unknown> {
  if (name === "search_workspace") {
    const q = String(args.query ?? "");
    const scopes = Array.isArray(args.scopes) ? args.scopes.map(String) : undefined;
    const limit = typeof args.limit === "number" ? args.limit : 10;
    const res = await searchWorkspace(q, scopes, limit);
    for (const c of res.citations) {
      if (!citations.some((x) => x.kind === c.kind && x.id === c.id && x.label === c.label)) {
        citations.push(c);
      }
    }
    return res.results;
  }
  if (name === "get_entity_dossier") {
    return getEntityDossier(String(args.entityType ?? ""), Number(args.id ?? 0));
  }
  if (name === "aggregate_stats") {
    return aggregateStats(String(args.dimension ?? "investor_stage"));
  }
  if (name === "get_daily_briefing") {
    return getDailyBriefing();
  }
  if (name === "propose_actions") {
    const intents = Array.isArray(args.intents) ? args.intents : [];
    const plan = await proposeActions(intents as Parameters<typeof proposeActions>[0]);
    if (plan.ok) {
      for (const st of plan.steps) proposedSteps.push(st);
    }
    return plan;
  }
  return { error: `未知工具: ${name}` };
}

async function runLocalFallback(userText: string): Promise<AgentChatResponse> {
  const briefing = await getDailyBriefing();
  const q = userText.replace(/[？?！!。，,请帮我查一下找看有哪些多少]/g, " ").trim();
  const isBriefingAsk = /简报|今天|逾期|风险|待办|停滞|重点|汇报|汇总/.test(userText);

  if (!q || (isBriefingAsk && q.length < 4)) {
    const lines = [
      `📅 **今日简报（${briefing.today}）**`,
      `- 逾期任务：${briefing.overdueTasks.length} 项 · 近3天到期：${briefing.dueSoonTasks.length} 项`,
      `- 停滞商机(>14天)：${briefing.staleOpportunities.length} 条 · 待回访样品：${briefing.pendingSamples.length} 条`,
      `- 未解决红灯风险：${briefing.openRisks.length} 条 · 今日日程：${briefing.todayEvents.length} 场`,
      `- 当前底账：客户 ${briefing.stats.accounts} · 投资人 ${briefing.stats.investors} · 人脉 ${briefing.stats.contacts} · 公司库 ${briefing.stats.companyLibrary}`,
      "",
      "注：当前环境变量尚未配置 `LLM_BASE_URL / LLM_API_KEY / LLM_MODEL`，已使用本地直连查库模式。配置大模型后即可支持自由多轮分析与一键生成待批复操作卡片。",
    ];
    return { reply: lines.join("\n"), citations: [], proposedSteps: [], mode: "local_fallback" };
  }

  const kw = q.split(/\s+/).find((s) => s.length >= 2) ?? q;
  const search = await searchWorkspace(kw, undefined, 6);
  const summaryLines: string[] = [`🔍 本地直连检索「${kw}」命中结果（未配置 LLM，展示实时查库结果）：`];
  for (const [scope, list] of Object.entries(search.results)) {
    if (Array.isArray(list) && list.length > 0) {
      summaryLines.push(`- **${scope}**：命中 ${list.length} 条`);
    }
  }
  if (search.citations.length === 0) {
    summaryLines.push("- 暂未命中相关记录，可尝试更换公司名、人名或到「底账 CRM」表内检索。");
  }
  return {
    reply: summaryLines.join("\n"),
    citations: search.citations,
    proposedSteps: [],
    mode: "local_fallback",
  };
}

export async function runPersonalAgent(history: AgentChatInputMessage[]): Promise<AgentChatResponse> {
  const trimmed = history.slice(-10);
  const lastUser = [...trimmed].reverse().find((m) => m.role === "user")?.content ?? "";
  if (!env.llm.baseUrl || !env.llm.apiKey || !env.llm.model) {
    return runLocalFallback(lastUser);
  }

  const briefing = await getDailyBriefing();
  const statsSummary = `客户 ${briefing.stats.accounts} / 商机 ${briefing.stats.opportunities} / 供应商 ${briefing.stats.suppliers} / 投资人 ${briefing.stats.investors} / 人脉 ${briefing.stats.contacts} / 公司库 ${briefing.stats.companyLibrary} / 融资事件 ${briefing.stats.fundingEvents}`;
  const messages: ChatMessage[] = [
    { role: "system", content: buildAgentSystemPrompt(briefing.today, briefing.weekOf, statsSummary) },
    ...trimmed.map((m) => ({ role: m.role, content: m.content })),
  ];

  const citations: Citation[] = [];
  const proposedSteps: Step[] = [];

  for (let round = 0; round < 5; round++) {
    const res = await chatWithTools({ messages, tools: AGENT_TOOL_DEFS });
    if (res.toolCalls.length > 0) {
      messages.push({ role: "assistant", content: res.content || null, tool_calls: res.toolCalls });
      for (const tc of res.toolCalls) {
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
        } catch {
          parsedArgs = {};
        }
        const out = await runToolByName(tc.function.name, parsedArgs, citations, proposedSteps);
        messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(out).slice(0, 12000) });
      }
      continue;
    }

    if (res.usedFallbackJsonMode) {
      const directive = extractJsonToolDirective(res.content);
      if (directive?.tool) {
        const out = await runToolByName(directive.tool, directive.args ?? {}, citations, proposedSteps);
        messages.push({ role: "assistant", content: res.content });
        messages.push({ role: "user", content: `工具 ${directive.tool} 返回结果：\n${JSON.stringify(out).slice(0, 12000)}` });
        continue;
      }
      if (directive?.reply) {
        if (Array.isArray(directive.proposedIntents) && directive.proposedIntents.length > 0) {
          await runToolByName("propose_actions", { intents: directive.proposedIntents }, citations, proposedSteps);
        }
        return { reply: directive.reply, citations, proposedSteps, mode: "llm" };
      }
    }

    return {
      reply: res.content || "已处理完成。",
      citations,
      proposedSteps,
      mode: "llm",
    };
  }

  return {
    reply: "已完成多轮检索与整理，请查看下方引用与待批复步骤。",
    citations,
    proposedSteps,
    mode: "llm",
  };
}
