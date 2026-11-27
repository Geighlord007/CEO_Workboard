import { z } from "zod";
import { randomUUID } from "node:crypto";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, authedQuery, publicQuery } from "./middleware";
import { getDb } from "./queries/connection";
import {
  settings,
  tasks,
  risks,
  milestones,
  accounts,
  opportunities,
  investors,
  suppliers,
  contacts,
  samples,
  followups,
} from "@db/schema";
import { addDays, dayFmt, mondayOf } from "./helpers";

const STAGE_PROB: Record<string, number> = {
  identify: 10,
  tech_discussion: 20,
  proposal_quote: 40,
  sample_poc: 60,
  contract: 80,
  delivery: 90,
  won: 100,
  lost: 0,
};

async function ensureToken(): Promise<string> {
  const db = getDb();
  const [row] = await db.select().from(settings).where(eq(settings.k, "shareToken"));
  if (row?.v) return row.v;
  const token = randomUUID();
  await db.insert(settings).values({ k: "shareToken", v: token });
  return token;
}

/** 周报路由：老板只读视图的公开聚合接口 + 令牌管理（需登录） */
export const reportRouter = createRouter({
  getToken: authedQuery.query(() => ensureToken()),

  rotateToken: authedQuery.mutation(async () => {
    const token = randomUUID();
    await getDb()
      .insert(settings)
      .values({ k: "shareToken", v: token })
      .onDuplicateKeyUpdate({ set: { v: token } });
    return token;
  }),

  /** 老板手机端周报聚合（任务/风险/商机管道/融资/采购/最近跟进/预警） */
  byToken: publicQuery
    .input(z.object({ token: z.string().min(8).max(100) }))
    .query(async ({ input }) => {
      const db = getDb();
      const [row] = await db.select().from(settings).where(eq(settings.k, "shareToken"));
      if (!row?.v || row.v !== input.token) {
        throw new TRPCError({ code: "NOT_FOUND", message: "链接无效或已过期" });
      }
      const now = new Date();
      const today = dayFmt(now);
      const mon = mondayOf(now);
      const weekOf = dayFmt(mon);
      const nextWeekOf = dayFmt(addDays(mon, 7));
      const staleCutoff = addDays(now, -14);
      const sampleCutoff = dayFmt(addDays(now, -7));

      const [
        weekTasks,
        nextTasks,
        openRisks,
        ms,
        oppRows,
        accRows,
        invRows,
        supRows,
        sampleRows,
        recentFollowupRows,
      ] = await Promise.all([
        db.select().from(tasks).where(eq(tasks.weekOf, weekOf)).orderBy(asc(tasks.done), asc(tasks.priority), asc(tasks.sortOrder), asc(tasks.id)),
        db.select().from(tasks).where(eq(tasks.weekOf, nextWeekOf)).orderBy(asc(tasks.priority), asc(tasks.sortOrder), asc(tasks.id)),
        db.select().from(risks).where(eq(risks.resolved, false)).orderBy(asc(risks.level)),
        db.select().from(milestones).orderBy(asc(milestones.targetDate)),
        db.select().from(opportunities).orderBy(desc(opportunities.updatedAt)),
        db.select({ id: accounts.id, name: accounts.name }).from(accounts),
        db.select({ id: investors.id, name: investors.name, firm: investors.firm, stage: investors.stage, round: investors.round, lastContactAt: investors.lastContactAt, nextAction: investors.nextAction }).from(investors),
        db.select({ id: suppliers.id, name: suppliers.name, stage: suppliers.stage, category: suppliers.category, risk: suppliers.risk, singleSource: suppliers.singleSource, amountCny: suppliers.amountCny }).from(suppliers),
        db.select().from(samples).orderBy(desc(samples.id)),
        db.select().from(followups).orderBy(desc(followups.followDate), desc(followups.id)).limit(10),
      ]);

      const accMap = new Map(accRows.map((a) => [a.id, a.name]));
      const supMap = new Map(supRows.map((s) => [s.id, s.name]));
      const invMap = new Map(invRows.map((i) => [i.id, i.name]));
      const conIds = recentFollowupRows.filter((f) => f.entityType === "contact").map((f) => f.entityId);
      const conRows = conIds.length
        ? await db.select({ id: contacts.id, name: contacts.name }).from(contacts).where(inArray(contacts.id, conIds))
        : [];
      const conMap = new Map(conRows.map((c) => [c.id, c.name]));

      const openOpps = oppRows.filter((o) => o.stage !== "won" && o.stage !== "lost");
      let totalAmount = 0;
      let weighted = 0;
      let staleCount = 0;
      const oppByStage: Record<string, { count: number; amount: number }> = {};
      const staleOpps: { id: number; title: string; accountName: string; stage: string; nextActionDue: string | null }[] = [];

      for (const o of openOpps) {
        const amt = Number(o.amountCny ?? 0);
        const prob = o.probability ?? STAGE_PROB[o.stage] ?? 0;
        totalAmount += amt;
        weighted += (amt * prob) / 100;
        oppByStage[o.stage] = oppByStage[o.stage] ?? { count: 0, amount: 0 };
        oppByStage[o.stage].count++;
        oppByStage[o.stage].amount += amt;
        const act = o.lastActivityAt ? new Date(o.lastActivityAt) : o.updatedAt;
        if ((o.nextActionDue && o.nextActionDue < today) || act < staleCutoff) {
          staleCount++;
          staleOpps.push({
            id: o.id,
            title: o.title,
            accountName: accMap.get(o.accountId) ?? `#${o.accountId}`,
            stage: o.stage,
            nextActionDue: o.nextActionDue,
          });
        }
      }

      const invByStage: Record<string, number> = {};
      for (const inv of invRows) invByStage[inv.stage] = (invByStage[inv.stage] ?? 0) + 1;
      const activeInvestors = invRows
        .filter((i) => !["to_contact", "funded", "declined", "withdrawn"].includes(i.stage))
        .slice(0, 8);

      const activeSuppliers = supRows.filter((s) => !["completed", "terminated"].includes(s.stage));
      const executingContracts = activeSuppliers.filter((s) => s.stage === "executing" || s.stage === "contract");
      const supplierAlerts = activeSuppliers.filter((s) => s.risk === "H" || s.singleSource).slice(0, 8);

      const overdueTasks = weekTasks.filter((t) => !t.done && t.dueDate && t.dueDate < today);
      const pendingSamples = sampleRows
        .filter((s) => s.status !== "passed" && s.status !== "failed" && ((s.followUpAt && s.followUpAt < today) || (s.sentAt && s.sentAt <= sampleCutoff)))
        .slice(0, 6);

      const recentFollowups = recentFollowupRows.map((f) => ({
        ...f,
        entityName:
          f.entityType === "account"
            ? accMap.get(f.entityId) ?? `#${f.entityId}`
            : f.entityType === "supplier"
              ? supMap.get(f.entityId) ?? `#${f.entityId}`
              : f.entityType === "investor"
                ? invMap.get(f.entityId) ?? `#${f.entityId}`
                : conMap.get(f.entityId) ?? `#${f.entityId}`,
      }));

      return {
        generatedAt: now,
        weekOf,
        nextWeekOf,
        weekTasks,
        nextTasks,
        risks: openRisks,
        milestones: ms,
        pipeline: {
          openCount: openOpps.length,
          totalAmount,
          weighted,
          staleCount,
          byStage: oppByStage,
          topOpps: openOpps.slice(0, 8).map((o) => ({
            id: o.id,
            title: o.title,
            accountName: accMap.get(o.accountId) ?? `#${o.accountId}`,
            stage: o.stage,
            amountCny: o.amountCny ? Number(o.amountCny) : null,
            nextActionDue: o.nextActionDue,
          })),
        },
        fundraising: {
          total: invRows.length,
          activeCount: invRows.filter((i) => !["to_contact", "funded", "declined", "withdrawn"].includes(i.stage)).length,
          byStage: invByStage,
          topActive: activeInvestors,
        },
        procurement: {
          activeCount: activeSuppliers.length,
          executingCount: executingContracts.length,
          alerts: supplierAlerts,
        },
        alerts: {
          overdueTasksCount: overdueTasks.length,
          staleOpps: staleOpps.slice(0, 6),
          pendingSamplesCount: pendingSamples.length,
        },
        recentFollowups,
      };
    }),
});
