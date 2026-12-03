import "./bootstrap-env";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { z } from "zod";
import { asc, desc, eq } from "drizzle-orm";
import { getDailyBriefing } from "../api/briefing";
import { aggregateStats, getEntityDossier, getMoleculeDossier, proposeActions, searchWorkspace } from "../api/agentTools";
import { executeSteps, executeStepsInput } from "../api/execute";
import { getDb } from "../api/queries/connection";
import { addDays, dayFmt, mondayOf } from "../api/helpers";
import { ensureV4Schema } from "../api/lib/schemaUpgrade";
import { CLOSED_OPP_STAGES, computePipelineAmounts } from "../api/metrics";
import { milestones, opportunities, risks, tasks } from "../db/schema";
import { intentsSchema, type LlmIntents } from "../contracts/commands";

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const TOOLS: McpTool[] = [
  {
    name: "wb_briefing",
    description:
      "获取 WorkBoard 今日幕僚简报与全局事实快照（今日日程、即将到期里程碑、本周任务进度、逾期任务、>14天停滞商机、活跃融资机构、样品测试预警、最近跟进、全库各表总行数）。用于每天早间/午后巡检或快速了解经营全局。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "wb_search",
    description:
      "跨 WorkBoard 全部业务与底账表检索（客户 accounts、联系人 contacts、商机 opportunities、供应商 suppliers、投资人 investors、公司库 company_library、融资事件 funding_events、任务 tasks、风险 risks、跟进 followups、法规 compliance、研究报告 research_reports、合同报价 docs、询价比价 rfqs、样品物流 samples）。",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "搜索关键词（公司名、分子名、人名、赛道、报告或关键词）" },
        scopes: {
          type: "array",
          items: { type: "string" },
          description: "可选作用域：accounts / contacts / opportunities / suppliers / investors / company_library / funding_events / tasks / risks / followups / compliance / research_reports / docs / rfqs / samples；不填则默认全库检索。",
        },
        limit: { type: "number", description: "每张表最多返回条数（1-30，默认 10）" },
      },
      required: ["query"],
    },
  },
  {
    name: "wb_molecule_dossier",
    description:
      "按核心分子（bLF / hOPN / BLG / CHASSIS）一键拉取跨表全景：任务、询价比价、关联合同、付款节点、法规申报进度、样品物流与关联研究报告（含云盘链接）。",
    inputSchema: {
      type: "object",
      properties: {
        molecule: { type: "string", enum: ["bLF", "hOPN", "BLG", "CHASSIS"] },
      },
      required: ["molecule"],
    },
  },
  {
    name: "wb_dossier",
    description:
      "读取某条客户/供应商/投资人/人脉/公司库记录的完整档案（含联系人、商机、样品、询价、质量事件、跟进时间线、外链文档）。",
    inputSchema: {
      type: "object",
      properties: {
        entityType: {
          type: "string",
          enum: ["account", "supplier", "investor", "contact", "company_library"],
        },
        id: { type: "number" },
      },
      required: ["entityType", "id"],
    },
  },
  {
    name: "wb_stats",
    description:
      "按维度聚合统计 WorkBoard 底账指标（investor_stage / supplier_category / opportunity_stage / account_stage / contact_role / research_category）。",
    inputSchema: {
      type: "object",
      properties: {
        dimension: {
          type: "string",
          enum: ["investor_stage", "supplier_category", "opportunity_stage", "account_stage", "contact_role", "research_category"],
        },
      },
      required: ["dimension"],
    },
  },
  {
    name: "wb_ceo_report",
    description:
      "生成 CEO 周报口吻的结构化事实汇总（本周/下周任务、未解风险、商机总额与加权管道、融资/采购聚合与重点里程碑）。用于周报草稿与经营汇报。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "wb_propose_changes",
    description:
      "安全只读提案（不直接写库！）：把结构化意图 intents 展开为带目标实体、变更字段与风险等级的可审阅 steps 数组。调用 wb_apply_changes 前必须先调用本工具并取得用户明确确认。",
    inputSchema: {
      type: "object",
      properties: {
        intents: {
          type: "array",
          description: "符合 @contracts/commands intentsSchema 白名单的意图数组",
          items: { type: "object" },
        },
      },
      required: ["intents"],
    },
  },
  {
    name: "wb_apply_changes",
    description:
      "事务落库执行（会真正修改数据库，支持单批事务回滚）：仅在用户明确确认 wb_propose_changes 预览步骤后调用。",
    inputSchema: {
      type: "object",
      properties: {
        steps: {
          type: "array",
          description: "由 wb_propose_changes 返回并经用户确认的 steps 数组",
          items: { type: "object" },
        },
      },
      required: ["steps"],
    },
  },
];
async function buildCeoReport() {
  const db = getDb();
  const now = new Date();
  const mon = mondayOf(now);
  const weekOf = dayFmt(mon);
  const nextWeekOf = dayFmt(addDays(mon, 7));

  const [briefing, weekTasks, nextTasks, openRisks, msRows, oppRows] = await Promise.all([
    getDailyBriefing(),
    db.select().from(tasks).where(eq(tasks.weekOf, weekOf)).orderBy(asc(tasks.done), asc(tasks.priority), asc(tasks.id)),
    db.select().from(tasks).where(eq(tasks.weekOf, nextWeekOf)).orderBy(asc(tasks.priority), asc(tasks.id)),
    db.select().from(risks).where(eq(risks.resolved, false)).orderBy(asc(risks.level)),
    db.select().from(milestones).orderBy(asc(milestones.targetDate)),
    db.select().from(opportunities).orderBy(desc(opportunities.updatedAt)),
  ]);

  const openOpps = oppRows.filter((o) => !CLOSED_OPP_STAGES.has(o.stage));
  const { totalAmount, weightedAmount } = computePipelineAmounts(openOpps);

  return {
    weekOf,
    nextWeekOf,
    generatedAt: now.toISOString(),
    pipeline: {
      openCount: openOpps.length,
      totalAmount,
      weightedAmount: Math.round(weightedAmount),
      staleCount: briefing.staleOpportunities.length,
      staleOpportunities: briefing.staleOpportunities.slice(0, 10),
    },
    tasks: {
      weekDone: weekTasks.filter((t) => t.done).length,
      weekTotal: weekTasks.length,
      overdueCount: briefing.overdueTasks.length,
      overdueTasks: briefing.overdueTasks.slice(0, 10),
      nextWeekCount: nextTasks.length,
    },
    risks: openRisks.map((r) => ({ id: r.id, title: r.title, level: r.level, needFrom: r.needFrom })),
    fundraising: briefing.activeInvestors,
    procurement: briefing.pendingSamples,
    recentFollowups: briefing.recentFollowups.slice(0, 10),
    milestones: msRows.slice(0, 8),
  };
}
const TOOL_NAMES = new Set(TOOLS.map((t) => t.name));

async function callTool(name: string, args: Record<string, unknown>) {
  if (!TOOL_NAMES.has(name)) {
    throw new Error(`未知工具: ${name}`);
  }
  await ensureV4Schema();
  switch (name) {
    case "wb_briefing":
      return await getDailyBriefing();
    case "wb_search": {
      const parsed = z
        .object({
          query: z.string().min(1),
          scopes: z.array(z.string()).optional(),
          limit: z.number().int().min(1).max(30).optional(),
        })
        .parse(args);
      return await searchWorkspace(parsed.query, parsed.scopes, parsed.limit ?? 10);
    }
    case "wb_molecule_dossier": {
      const parsed = z.object({ molecule: z.enum(["bLF", "hOPN", "BLG", "CHASSIS"]) }).parse(args);
      return await getMoleculeDossier(parsed.molecule);
    }
    case "wb_dossier": {
      const parsed = z
        .object({
          entityType: z.enum(["account", "supplier", "investor", "contact", "company_library"]),
          id: z.number().int().positive(),
        })
        .parse(args);
      return await getEntityDossier(parsed.entityType, parsed.id);
    }
    case "wb_stats": {
      const parsed = z
        .object({
          dimension: z.enum(["investor_stage", "supplier_category", "opportunity_stage", "account_stage", "contact_role", "research_category"]),
        })
        .parse(args);
      return await aggregateStats(parsed.dimension);
    }
    case "wb_ceo_report":
      return await buildCeoReport();
    case "wb_propose_changes": {
      const parsed = intentsSchema.shape.intents.parse(args.intents);
      return await proposeActions(parsed as LlmIntents["intents"]);
    }
    case "wb_apply_changes": {
      const parsed = executeStepsInput.parse({ steps: args.steps });
      return await executeSteps(parsed.steps);
    }
    default:
      throw new Error(`未知工具: ${name}`);
  }
}
export async function handleMcpMessage(msg: JsonRpcRequest): Promise<Record<string, unknown> | null> {
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined || msg.id === null;

  if (msg.method === "notifications/initialized" || msg.method === "notifications/cancelled") {
    return null;
  }

  try {
    if (msg.method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "workboard-mcp", version: "1.0.0" },
        },
      };
    }
    if (msg.method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }
    if (msg.method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
    }
    if (msg.method === "tools/call") {
      const p = msg.params ?? {};
      const name = typeof p.name === "string" ? p.name : "";
      const rawArgs = (typeof p.arguments === "object" && p.arguments !== null ? p.arguments : {}) as Record<string, unknown>;
      try {
        const out = await callTool(name, rawArgs);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
            isError: false,
          },
        };
      } catch (err) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: `工具执行失败: ${err instanceof Error ? err.message : String(err)}` }],
            isError: true,
          },
        };
      }
    }
    if (isNotification) return null;
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${msg.method}` },
    };
  } catch (err) {
    if (isNotification) return null;
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
    };
  }
}

function startStdio() {
  console.log = (...args: unknown[]) => console.error(...args);
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const inFlight = new Set<Promise<void>>();

  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const task = (async () => {
      try {
        const parsed = JSON.parse(trimmed) as JsonRpcRequest;
        const res = await handleMcpMessage(parsed);
        if (res) process.stdout.write(`${JSON.stringify(res)}\n`);
      } catch (err) {
        const errRes = {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: `Parse error: ${err instanceof Error ? err.message : String(err)}` },
        };
        process.stdout.write(`${JSON.stringify(errRes)}\n`);
      }
    })();
    inFlight.add(task);
    void task.finally(() => inFlight.delete(task));
  });

  rl.on("close", () => {
    void Promise.allSettled(inFlight).then(() => process.exit(0));
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  startStdio();
}
