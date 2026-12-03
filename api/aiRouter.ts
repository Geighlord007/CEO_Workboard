/**
 * 看板指令助手 & Personal Agent 路由
 * - ai.plan / ai.execute：兼容旧版快捷栏（execute 严格限定 adminWrite）
 * - ai.briefing：确定性今日简报（纯 SQL，无需 LLM）
 * - ai.chat：多轮 Personal Agent 对话（全库检索 + 呈批步骤生成 + 无 LLM 降级）
 */
import { z } from "zod";
import { eq, inArray } from "drizzle-orm";
import { createRouter, authedQuery, adminWrite } from "./middleware";
import { getDb } from "./queries/connection";
import { tasks, risks, notes, activity, accounts, opportunities, suppliers } from "@db/schema";
import { addDays, dayFmt, mondayOf, weekdayCn } from "./helpers";
import { chatJson } from "./lib/llm";
import { env } from "./lib/env";
import { planFromIntents, type PlanCtx, type TaskRow, type RiskRow, type NoteRow } from "./plan";
import { executeSteps, type ExecuteResult } from "./execute";
import { runApprovedProposal, saveProposal } from "./proposalStore";
import { getDailyBriefing } from "./briefing";
import { runPersonalAgent } from "./agent";
import type { PlanReply } from "@contracts/commands";

export type AiPlanResp = PlanReply | { ok: false; code: "not_configured"; message: string };

export function buildSystemPrompt(): string {
  return `你是「每周任务控制台」的命令理解器。用户会用自然语言要求修改看板数据，你要把它翻译成白名单操作。

严格规则：
1. 只输出一个 JSON 对象，不要任何解释、不要 markdown 代码块。两种形状二选一：
   {"intents":[...]}  或  {"ask":"需要向用户确认的一句话"}
2. 用户消息末尾会附"当前上下文"JSON，含三周的周起始日期（weekOf）、任务/风险/便签 id，以及 CRM 客户（accounts）、商机（opportunities）、供应商（suppliers）列表。规则：
   - 涉及已有任务/风险/便签/商机时，id 只能取上下文里真实存在的 id；禁止编造 id。
   - 新建联系人、商机、沟通记录、样品、询价、供应商事件时，accountId / subjectId / supplierId / opportunityId 也必须取自上下文真实 id。
   - 表示"全部/所有/都"时，把对应范围内每个 id 展开成独立 intent（逐个列出）。
   - 新建任务（task.create）的 weekOf 必须取上下文列出的 weekOf 之一；业务线不确定用 "bd"。
   - 用户说相对时间（明天/周五/下周X/月底）时，按上下文给的"今天日期"换算成 YYYY-MM-DD。
3. 只有用户明确表达修改意图才返回 intents；若只是询问/信息不足/无法唯一确定目标，
   一律返回 {"ask":"..."}，用一句话问清楚，绝不猜测执行。
4. 支持的操作 kind 及字段：
   - task.done / task.update / task.create / task.remove / task.carry
   - risk.create / risk.resolve / risk.remove
   - note.create / note.remove / event.create / milestone.create / offwork.set
   - account.create / contact.add / opp.create / opp.stage / activity.log
   - supplier.create / sample.create / supplier.rfq / supplier.event
   - followup.log {"kind":"followup.log","entityType":"account|supplier|investor|contact","entityId":id,"title":"摘要","followDate":"YYYY-MM-DD","note":"...或null","nextActionAt":"YYYY-MM-DD或null","createTask":true|false}
5. 业务线关键词：BD/拓展/客户/渠道/商机→bd；调研/研究/竞品/政策/市场→research；
   供应商/交付/质量/产能→supplier；老板/CEO/董事会/行程/会务/投资人→ceo。`;
}

export function buildUserPrompt(text: string, ctx: PlanCtx): string {
  const todayLabel = `${ctx.today}（周${weekdayCn(ctx.today)}）`;
  const tasksJson = ctx.tasks.map((t) => ({
    id: t.id, title: t.title, weekOf: t.weekOf, track: t.track, priority: t.priority, done: t.done, dueDate: t.dueDate,
  }));
  const ctxJson = JSON.stringify({
    today: ctx.today,
    todayLabel,
    weeks: ctx.allowedWeeks.map((w, i) => ({ weekOf: w, tag: ["上周", "本周", "下周"][i] })),
    tasks: tasksJson,
    risks: ctx.risks.map((r) => ({ id: r.id, title: r.title, level: r.level, resolved: r.resolved })),
    notes: ctx.notes.map((n) => ({ id: n.id, content: n.content.slice(0, 120) })),
    accounts: ctx.accounts,
    opportunities: ctx.opportunities.map((o) => ({ id: o.id, title: o.title, accountId: o.accountId, stage: o.stage })),
    suppliers: ctx.suppliers,
  });
  return `用户指令：${text}\n\n=====当前上下文=====\n${ctxJson}`;
}

export const aiRouter = createRouter({
  /** 确定性每日幕僚简报（无需 LLM） */
  briefing: authedQuery.query(() => getDailyBriefing()),

  /** 多轮 Personal Agent 对话（检索全库 + 本地文件索引 + 生成待确认步骤） */
  chat: authedQuery
    .input(
      z.object({
        messages: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string().trim().min(1).max(6000),
            }),
          )
          .min(1)
          .max(20),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const res = await runPersonalAgent(input.messages);
      if (res.proposedSteps.length > 0) {
        const saved = await saveProposal(res.proposedSteps, ctx.user.email ?? ctx.user.name ?? null);
        return { ...res, planId: saved.planId, planExpiresAt: saved.expiresAt };
      }
      return res;
    }),

  /** 兼容旧版指令解析入口（已收紧上下文规模，推荐使用 ai.chat） */
  plan: authedQuery
    .input(z.object({ text: z.string().trim().min(1).max(2000) }))
    .mutation(async ({ input, ctx }): Promise<AiPlanResp & { planId?: string; planExpiresAt?: string }> => {
      const { llm } = env;
      if (!llm.baseUrl || !llm.apiKey || !llm.model) {
        return {
          ok: false,
          code: "not_configured",
          message: "尚未配置 LLM（LLM_BASE_URL / LLM_API_KEY / LLM_MODEL）。请在环境变量中配置后刷新。",
        };
      }

      const db = getDb();
      const mon = mondayOf(new Date());
      const [prevW, thisW, nextW] = [dayFmt(addDays(mon, -7)), dayFmt(mon), dayFmt(addDays(mon, 7))];
      const [taskRows, riskRows, noteRows, accountRows, oppRows, supplierRows] = await Promise.all([
        db.select().from(tasks).where(inArray(tasks.weekOf, [prevW, thisW, nextW])),
        db.select().from(risks),
        db.select().from(notes),
        db.select({ id: accounts.id, name: accounts.name }).from(accounts).orderBy(accounts.name).limit(50),
        db
          .select({ id: opportunities.id, title: opportunities.title, accountId: opportunities.accountId, stage: opportunities.stage })
          .from(opportunities)
          .limit(60),
        db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).orderBy(suppliers.name).limit(40),
      ]);
      const todayStr = dayFmt(new Date());
      const actRows = await db.select().from(activity).where(eq(activity.day, todayStr)).limit(1);

      const planCtx: PlanCtx = {
        today: todayStr,
        allowedWeeks: [prevW, thisW, nextW],
        tasks: taskRows.map<TaskRow>((t) => ({
          id: t.id, title: t.title, weekOf: t.weekOf, track: t.track as TaskRow["track"], priority: t.priority,
          done: t.done, dueDate: t.dueDate, link: t.link, sortOrder: t.sortOrder, completedDay: t.completedDay,
        })),
        risks: riskRows.map<RiskRow>((r) => ({
          id: r.id, title: r.title, detail: r.detail, needFrom: r.needFrom, level: r.level, resolved: r.resolved,
        })),
        notes: noteRows.map<NoteRow>((n) => ({ id: n.id, content: n.content, sortOrder: n.sortOrder })),
        activityToday: actRows[0] ? { minutes: actRows[0].offworkMin } : null,
        accounts: accountRows,
        opportunities: oppRows,
        suppliers: supplierRows,
      };

      const userPrompt = buildUserPrompt(input.text, planCtx);
      let raw: string;
      try {
        raw = await chatJson({ system: buildSystemPrompt(), user: userPrompt });
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          code: "error",
          message: `智能助手暂不可用（${reason.slice(0, 120)}），请稍后再试。`,
        };
      }
      const planned = planFromIntents(raw, planCtx);
      if (planned.ok && planned.steps.length > 0) {
        const saved = await saveProposal(planned.steps, ctx.user.email ?? ctx.user.name ?? null);
        return { ...planned, planId: saved.planId, planExpiresAt: saved.expiresAt };
      }
      return planned;
    }),

  /** 按服务端提案编号执行已勾选步骤（防篡改、防重复执行、单事务回滚、记录批准人） */
  execute: adminWrite
    .input(
      z.object({
        planId: z.string().min(8).max(64),
        selectedIndices: z.array(z.number().int().min(0).max(60)).min(1).max(60),
      }),
    )
    .mutation(async ({ input, ctx }): Promise<ExecuteResult & { planId?: string; approvedBy?: string }> => {
      const approver = ctx.user.email ?? ctx.user.name ?? `user#${ctx.user.id}`;
      return runApprovedProposal({
        planId: input.planId,
        selectedIndices: input.selectedIndices,
        approvedBy: approver,
        executor: executeSteps,
      });
    }),
});
