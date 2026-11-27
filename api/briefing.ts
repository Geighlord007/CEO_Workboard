/**
 * 确定性每日幕僚简报引擎（纯 SQL 聚合，零 LLM 耗时）
 * 为首页驾驶舱、CEO 周报与智能体首轮上下文提供统一事实底座。
 */
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "./queries/connection";
import {
  accounts,
  opportunities,
  suppliers,
  investors,
  contacts,
  companyLibrary,
  fundingEvents,
  tasks,
  events,
  milestones,
  risks,
  samples,
  followups,
} from "@db/schema";
import { addDays, dayFmt, mondayOf } from "./helpers";

export async function getDailyBriefing() {
  const db = getDb();
  const now = new Date();
  const today = dayFmt(now);
  const mon = mondayOf(now);
  const weekOf = dayFmt(mon);
  const soon3 = dayFmt(addDays(now, 3));
  const soon14 = dayFmt(addDays(now, 14));
  const staleOppCutoff = addDays(now, -14);
  const staleAccDay = dayFmt(addDays(now, -21));
  const sampleWarnDay = dayFmt(addDays(now, -7));

  const [
    [accCnt],
    [conCnt],
    [supCnt],
    [invCnt],
    [oppCnt],
    [libCnt],
    [fundCnt],
    openTaskRows,
    todayEventRows,
    milestoneRows,
    openRiskRows,
    oppRows,
    accountRows,
    sampleRows,
    investorRows,
    recentFollowupRows,
  ] = await Promise.all([
    db.select({ n: sql<number>`count(*)` }).from(accounts),
    db.select({ n: sql<number>`count(*)` }).from(contacts),
    db.select({ n: sql<number>`count(*)` }).from(suppliers),
    db.select({ n: sql<number>`count(*)` }).from(investors),
    db.select({ n: sql<number>`count(*)` }).from(opportunities),
        db.select({ n: sql<number>`count(*)` }).from(companyLibrary),
    db.select({ n: sql<number>`count(*)` }).from(fundingEvents),
    db.select().from(tasks).where(eq(tasks.done, false)).orderBy(asc(tasks.priority), asc(tasks.dueDate)),
    db.select().from(events).where(eq(events.date, today)).orderBy(asc(events.startMin)),
    db.select().from(milestones).orderBy(asc(milestones.targetDate)),
    db.select().from(risks).where(eq(risks.resolved, false)).orderBy(asc(risks.level)),
    db.select().from(opportunities).orderBy(desc(opportunities.updatedAt)),
    db.select({
      id: accounts.id,
      name: accounts.name,
      stage: accounts.stage,
      relationshipType: accounts.relationshipType,
      nextActionAt: accounts.nextActionAt,
      lastContactAt: accounts.lastContactAt,
    }).from(accounts),
    db.select().from(samples).orderBy(desc(samples.id)),
    db.select({
      id: investors.id,
      name: investors.name,
      firm: investors.firm,
      stage: investors.stage,
      round: investors.round,
      lastContactAt: investors.lastContactAt,
      nextAction: investors.nextAction,
    }).from(investors),
    db.select().from(followups).orderBy(desc(followups.followDate), desc(followups.id)).limit(8),
  ]);

  const accNameMap = new Map(accountRows.map((a) => [a.id, a.name]));
  const supIds = recentFollowupRows.filter((f) => f.entityType === "supplier").map((f) => f.entityId);
  const invNameMap = new Map(investorRows.map((i) => [i.id, i.name]));
  const conIds = recentFollowupRows.filter((f) => f.entityType === "contact").map((f) => f.entityId);
  const [supRowsForName, conRowsForName] = await Promise.all([
    supIds.length ? db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).where(inArray(suppliers.id, supIds)) : [],
    conIds.length ? db.select({ id: contacts.id, name: contacts.name }).from(contacts).where(inArray(contacts.id, conIds)) : [],
  ]);
  const supNameMap = new Map(supRowsForName.map((s) => [s.id, s.name]));
  const conNameMap = new Map(conRowsForName.map((c) => [c.id, c.name]));

  const overdueTasks = openTaskRows.filter((t) => t.dueDate && t.dueDate < today);
  const dueSoonTasks = openTaskRows.filter((t) => t.dueDate && t.dueDate >= today && t.dueDate <= soon3);
  const upcomingMilestones = milestoneRows.filter((m) => m.targetDate <= soon14);

  const openOpps = oppRows.filter((o) => o.stage !== "won" && o.stage !== "lost");
  const staleOpportunities = openOpps
    .filter((o) => {
      const dueOverdue = o.nextActionDue != null && o.nextActionDue < today;
      const act = o.lastActivityAt ? new Date(o.lastActivityAt) : o.updatedAt;
      return dueOverdue || act < staleOppCutoff;
    })
    .slice(0, 12)
    .map((o) => ({
      id: o.id,
      title: o.title,
      accountId: o.accountId,
      accountName: accNameMap.get(o.accountId) ?? `#${o.accountId}`,
      stage: o.stage,
      nextAction: o.nextAction,
      nextActionDue: o.nextActionDue,
      amountCny: o.amountCny ? Number(o.amountCny) : null,
    }));

  const staleAccounts = accountRows
    .filter((a) => {
      if (["inactive", "lost", "ended", "dropped", "failed"].includes(a.stage)) return false;
      if (a.nextActionAt && a.nextActionAt < today) return true;
      return a.lastContactAt != null && a.lastContactAt < staleAccDay;
    })
    .slice(0, 10);

  const pendingSamples = sampleRows
    .filter((s) => {
      if (s.status === "passed" || s.status === "failed") return false;
      if (s.followUpAt && s.followUpAt < today) return true;
      return s.sentAt != null && s.sentAt <= sampleWarnDay;
    })
    .slice(0, 10)
    .map((s) => ({
      ...s,
      accountName: s.accountId ? accNameMap.get(s.accountId) ?? `#${s.accountId}` : null,
    }));

  const stageCounts: Record<string, number> = {};
  for (const inv of investorRows) {
    stageCounts[inv.stage] = (stageCounts[inv.stage] ?? 0) + 1;
  }
  const invRank: Record<string, number> = {
    closing: 0,
    ts: 1,
    dd: 2,
    pitched: 3,
    deck: 4,
    contacted: 5,
  };
  const activeInvestors = investorRows
    .filter((i) => !["to_contact", "funded", "declined", "withdrawn"].includes(i.stage))
    .sort((a, b) => {
      const d = (invRank[a.stage] ?? 9) - (invRank[b.stage] ?? 9);
      if (d !== 0) return d;
      return (b.lastContactAt ?? "").localeCompare(a.lastContactAt ?? "");
    })
    .slice(0, 15);

  const recentFollowups = recentFollowupRows.map((f) => ({
    ...f,
    entityName:
      f.entityType === "account"
        ? accNameMap.get(f.entityId) ?? `#${f.entityId}`
        : f.entityType === "supplier"
          ? supNameMap.get(f.entityId) ?? `#${f.entityId}`
          : f.entityType === "investor"
            ? invNameMap.get(f.entityId) ?? `#${f.entityId}`
            : conNameMap.get(f.entityId) ?? `#${f.entityId}`,
  }));

  return {
    today,
    weekOf,
    stats: {
      accounts: Number(accCnt?.n ?? 0),
      contacts: Number(conCnt?.n ?? 0),
      suppliers: Number(supCnt?.n ?? 0),
      investors: Number(invCnt?.n ?? 0),
      opportunities: Number(oppCnt?.n ?? 0),
      companyLibrary: Number(libCnt?.n ?? 0),
      fundingEvents: Number(fundCnt?.n ?? 0),
    },
    overdueTasks,
    dueSoonTasks,
    todayEvents: todayEventRows,
    upcomingMilestones,
    staleOpportunities,
    staleAccounts,
    pendingSamples,
    openRisks: openRiskRows,
    activeInvestors: {
      total: investorRows.length,
      stageCounts,
      items: activeInvestors,
    },
    recentFollowups,
  };
}
