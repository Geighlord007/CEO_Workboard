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
  docs,
  paymentMilestones,
  complianceItems,
  complianceMaterials,
  rfqs,
} from "@db/schema";
import { addDays, dayFmt, mondayOf } from "./helpers";
import { MOLECULE_KEYS, TRACK_KEYS, normalizeTrack } from "@contracts/dash";
import { normalizeComplianceStage } from "@contracts/crm";
import {
  CLOSED_OPP_STAGES,
  CLOSED_SAMPLE_STATUS,
  INACTIVE_ACCOUNT_STAGES,
  INACTIVE_INVESTOR_STAGES,
  isOverdueTask,
  isPendingSample,
  isStaleOpportunity,
  isStaleSupplier,
} from "./metrics";

export async function getDailyBriefing() {
  const db = getDb();
  const now = new Date();
  const today = dayFmt(now);
  const mon = mondayOf(now);
  const weekOf = dayFmt(mon);
  const soon3 = dayFmt(addDays(now, 3));
  const soon7 = dayFmt(addDays(now, 7));
  const soon14 = dayFmt(addDays(now, 14));
  const soon30 = dayFmt(addDays(now, 30));
  const waitingMeCutoff = dayFmt(addDays(now, -3));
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
    allTaskRows,
    todayEventRows,
    milestoneRows,
    openRiskRows,
    oppRows,
    accountRows,
    supplierRows,
    sampleRows,
    investorRows,
    recentFollowupRows,
    paymentRows,
    complianceRows,
    materialRows,
    docRows,
    rfqRows,
  ] = await Promise.all([
    db.select({ n: sql<number>`count(*)` }).from(accounts),
    db.select({ n: sql<number>`count(*)` }).from(contacts),
    db.select({ n: sql<number>`count(*)` }).from(suppliers),
    db.select({ n: sql<number>`count(*)` }).from(investors),
    db.select({ n: sql<number>`count(*)` }).from(opportunities),
    db.select({ n: sql<number>`count(*)` }).from(companyLibrary),
    db.select({ n: sql<number>`count(*)` }).from(fundingEvents),
    db.select().from(tasks).orderBy(asc(tasks.priority), asc(tasks.dueDate)),
    db.select().from(events).where(eq(events.date, today)).orderBy(asc(events.startMin)),
    db.select().from(milestones).orderBy(asc(milestones.targetDate)),
    db.select().from(risks).where(eq(risks.resolved, false)).orderBy(asc(risks.level)),
    db.select().from(opportunities).orderBy(desc(opportunities.updatedAt)),
    db.select({
      id: accounts.id,
      name: accounts.name,
      stage: accounts.stage,
      industry: accounts.industry,
      relationshipType: accounts.relationshipType,
      nextActionAt: accounts.nextActionAt,
      lastContactAt: accounts.lastContactAt,
    }).from(accounts),
    db.select({
      id: suppliers.id,
      name: suppliers.name,
      stage: suppliers.stage,
      category: suppliers.category,
      nextAction: suppliers.nextAction,
      nextActionDue: suppliers.nextActionDue,
      waitingOn: suppliers.waitingOn,
      waitingWho: suppliers.waitingWho,
      waitingSince: suppliers.waitingSince,
      lastActivityAt: suppliers.lastActivityAt,
      updatedAt: suppliers.updatedAt,
    }).from(suppliers),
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
    db.select().from(paymentMilestones).orderBy(asc(paymentMilestones.dueDate)).limit(80),
    db.select().from(complianceItems).orderBy(asc(complianceItems.dueDate)).limit(60),
    db.select().from(complianceMaterials).orderBy(asc(complianceMaterials.dueDate), asc(complianceMaterials.id)).limit(200),
    db.select().from(docs).orderBy(desc(docs.id)).limit(100),
    db.select().from(rfqs).orderBy(desc(rfqs.id)).limit(80),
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

  const openTaskRows = allTaskRows.filter((t) => !t.done);
  const overdueTasks = openTaskRows.filter((t) => isOverdueTask(t, today));
  const dueSoonTasks = openTaskRows.filter((t) => t.dueDate && t.dueDate >= today && t.dueDate <= soon3);
  const upcomingMilestones = milestoneRows.filter((m) => m.targetDate <= soon14);

  const openOpps = oppRows.filter((o) => !CLOSED_OPP_STAGES.has(o.stage));
  const staleOpportunities = openOpps
    .filter((o) => isStaleOpportunity(o, today, staleOppCutoff, waitingMeCutoff))
    .slice(0, 12)
    .map((o) => ({
      id: o.id,
      title: o.title,
      accountId: o.accountId,
      accountName: accNameMap.get(o.accountId) ?? `#${o.accountId}`,
      stage: o.stage,
      nextAction: o.nextAction,
      nextActionDue: o.nextActionDue,
      waitingOn: o.waitingOn,
      waitingWho: o.waitingWho,
      currency: o.currency,
      amountCny: o.amountCny ? Number(o.amountCny) : null,
    }));

  const oppTitleMap = new Map(oppRows.map((o) => [o.id, o.title]));
  const supFullNameMap = new Map(supplierRows.map((s) => [s.id, s.name]));
  const compTitleMap = new Map(complianceRows.map((c) => [c.id, c]));
  const resolveSubject = (type: string, id: number) =>
    type === "supplier" ? (supFullNameMap.get(id) ?? `供应商 #${id}`)
      : type === "opportunity" ? (oppTitleMap.get(id) ?? `商机 #${id}`)
        : type === "compliance" ? (compTitleMap.get(id)?.title ?? `合规 #${id}`)
          : (accNameMap.get(id) ?? `客户 #${id}`);

  const staleSuppliers = supplierRows
    .filter((s) => isStaleSupplier(s, today, staleOppCutoff, waitingMeCutoff))
    .slice(0, 10);

  const enrichedPayments = paymentRows.map((p) => ({
    ...p,
    subjectName: resolveSubject(p.subjectType, p.subjectId),
    direction: p.subjectType === "supplier" ? ("payable" as const) : ("receivable" as const),
  }));
  const pendingPayments = enrichedPayments
    .filter((p) => p.paidStatus !== "settled" && (p.paidStatus === "sent" || (p.dueDate != null && p.dueDate <= soon7)))
    .slice(0, 12);

  const payableByCurrency: Record<string, number> = {};
  const receivableByCurrency: Record<string, number> = {};
  const cash30dItems = enrichedPayments.filter(
    (p) => p.paidStatus !== "settled" && (p.paidStatus === "sent" || (p.dueDate != null && p.dueDate <= soon30)),
  );
  for (const p of cash30dItems) {
    const cur = p.currency || "CNY";
    const amt = Number(p.amount ?? 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    if (p.direction === "payable") payableByCurrency[cur] = (payableByCurrency[cur] ?? 0) + amt;
    else receivableByCurrency[cur] = (receivableByCurrency[cur] ?? 0) + amt;
  }

  const matsByComp = new Map<number, typeof materialRows>();
  for (const m of materialRows) {
    const list = matsByComp.get(m.complianceId) ?? [];
    list.push(m);
    matsByComp.set(m.complianceId, list);
  }
  const overdueMaterials = materialRows
    .filter((m) => m.status !== "done" && m.status !== "na" && (m.status === "blocked" || (m.dueDate != null && m.dueDate <= soon7)))
    .slice(0, 12)
    .map((m) => ({
      ...m,
      complianceTitle: compTitleMap.get(m.complianceId)?.title ?? `专项 #${m.complianceId}`,
      complianceCategory: compTitleMap.get(m.complianceId)?.category ?? "regulatory",
      molecule: compTitleMap.get(m.complianceId)?.molecule ?? null,
      isOverdue: m.dueDate != null && m.dueDate < today,
    }));

  const upcomingMaterials = materialRows
    .filter((m) => m.status !== "done" && m.status !== "na" && (m.status === "blocked" || (m.dueDate != null && m.dueDate <= soon14)))
    .slice(0, 16)
    .map((m) => ({
      ...m,
      complianceTitle: compTitleMap.get(m.complianceId)?.title ?? `专项 #${m.complianceId}`,
      molecule: compTitleMap.get(m.complianceId)?.molecule ?? null,
      isOverdue: m.dueDate != null && m.dueDate < today,
    }));

  const complianceEnriched = complianceRows.map((c) => {
    const list = (matsByComp.get(c.id) ?? []).filter((m) => m.status !== "na");
    const openList = list.filter((m) => m.status !== "done");
    const materialDone = list.filter((m) => m.status === "done").length;
    const alertMats = openList.filter((m) => m.status === "blocked" || (m.dueDate != null && m.dueDate < today));
    const currentStep = openList.find((m) => m.status === "in_progress") ?? openList[0] ?? null;
    const datedOpen = openList.filter((m) => m.dueDate != null).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
    return {
      ...c,
      stage: normalizeComplianceStage(c.stage),
      materialTotal: list.length,
      materialDone,
      materialAlertCount: alertMats.length,
      nextBlocker: alertMats[0]?.title ?? null,
      currentStepTitle: currentStep?.title ?? null,
      nextDueDate: datedOpen[0]?.dueDate ?? c.dueDate ?? null,
    };
  });
  const upcomingCompliance = complianceEnriched
    .filter((c) => c.stage !== "completed" && (c.stage === "restricted" || c.materialAlertCount > 0 || (c.dueDate != null && c.dueDate <= soon14)))
    .slice(0, 10);
  const complianceProgress = complianceEnriched
    .filter((c) => c.stage !== "completed")
    .slice(0, 6);

  const staleAccounts = accountRows
    .filter((a) => {
      if (INACTIVE_ACCOUNT_STAGES.has(a.stage)) return false;
      if (a.nextActionAt && a.nextActionAt < today) return true;
      return a.lastContactAt != null && a.lastContactAt < staleAccDay;
    })
    .slice(0, 10);

  const pendingSamples = sampleRows
    .filter((s) => isPendingSample(s, today, sampleWarnDay))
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
    .filter((i) => !INACTIVE_INVESTOR_STAGES.has(i.stage))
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

  const todayTasks = openTaskRows.filter((t) => t.dueDate === today);

  const staleDocs = docRows
    .map((d) => {
      const missingArchive = (d.kind === "contract" || d.kind === "nda") && d.signStatus !== "expired" && !d.url?.trim();
      return {
        ...d,
        missingArchive,
        subjectName: resolveSubject(d.subjectType, d.subjectId),
      };
    })
    .filter(
      (d) =>
        d.signStatus === "waiting_us" ||
        d.signStatus === "waiting_them" ||
        d.missingArchive ||
        (d.expiresAt != null && d.expiresAt <= soon30 && d.signStatus !== "expired"),
    )
    .slice(0, 16);

  type WaitingItem = {
    kind: "opportunity" | "supplier" | "doc";
    id: number;
    title: string;
    subtitle: string;
    waitingWho: string | null;
    since: string | null;
  };
  const waitingOnMe: WaitingItem[] = [
    ...openOpps
      .filter((o) => o.waitingOn === "me")
      .map((o) => ({ kind: "opportunity" as const, id: o.id, title: o.title, subtitle: accNameMap.get(o.accountId) ?? "", waitingWho: o.waitingWho ?? null, since: o.waitingSince ?? null })),
    ...supplierRows
      .filter((s) => s.waitingOn === "me" && s.stage !== "completed" && s.stage !== "terminated")
      .map((s) => ({ kind: "supplier" as const, id: s.id, title: s.name, subtitle: s.nextAction ?? "", waitingWho: s.waitingWho ?? null, since: s.waitingSince ?? null })),
    ...staleDocs
      .filter((d) => d.signStatus === "waiting_us")
      .map((d) => ({ kind: "doc" as const, id: d.id, title: d.title, subtitle: d.subjectName, waitingWho: "我方签署", since: null })),
  ].slice(0, 15);

  const waitingOnOthers: WaitingItem[] = [
    ...openOpps
      .filter((o) => o.waitingOn === "them")
      .map((o) => ({ kind: "opportunity" as const, id: o.id, title: o.title, subtitle: accNameMap.get(o.accountId) ?? "", waitingWho: o.waitingWho ?? null, since: o.waitingSince ?? null })),
    ...supplierRows
      .filter((s) => s.waitingOn === "them" && s.stage !== "completed" && s.stage !== "terminated")
      .map((s) => ({ kind: "supplier" as const, id: s.id, title: s.name, subtitle: s.nextAction ?? "", waitingWho: s.waitingWho ?? null, since: s.waitingSince ?? null })),
    ...staleDocs
      .filter((d) => d.signStatus === "waiting_them")
      .map((d) => ({ kind: "doc" as const, id: d.id, title: d.title, subtitle: d.subjectName, waitingWho: "对方签署", since: null })),
  ].slice(0, 15);

  const supCatMap = new Map<string, { count: number; activeCount: number }>();
  const supStageMap = new Map<string, number>();
  for (const s of supplierRows) {
    const cat = s.category || "other";
    const active = s.stage !== "completed" && s.stage !== "terminated";
    const prev = supCatMap.get(cat) ?? { count: 0, activeCount: 0 };
    prev.count += 1;
    if (active) prev.activeCount += 1;
    supCatMap.set(cat, prev);
    supStageMap.set(s.stage, (supStageMap.get(s.stage) ?? 0) + 1);
  }
  const supplierByCategory = [...supCatMap.entries()]
    .map(([key, v]) => ({ key, count: v.count, activeCount: v.activeCount }))
    .sort((a, b) => b.count - a.count);
  const supplierByStage = [...supStageMap.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count);

  const activeRegMats = materialRows.filter((m) => m.status !== "na");
  const regMatOverdue = activeRegMats.filter(
    (m) => m.status !== "done" && (m.status === "blocked" || (m.dueDate != null && m.dueDate < today)),
  ).length;
  const activeComps = complianceEnriched.filter((c) => c.stage !== "completed");
  const activeSamples = sampleRows.filter((s) => !CLOSED_SAMPLE_STATUS.has(s.status));
  const closedSamplesCount = sampleRows.length - activeSamples.length;
  const overdueSamplesCount = sampleRows.filter((s) => isPendingSample(s, today, sampleWarnDay)).length;

  const workstreamStats = TRACK_KEYS.map((key) => {
    const list = allTaskRows.filter((t) => normalizeTrack(t.track) === key);
    const openList = list.filter((t) => !t.done);
    const open = openList.length;
    const overdueTasks = openList.filter((t) => isOverdueTask(t, today)).length;
    const overdue = key === "regulatory" ? overdueTasks + regMatOverdue + activeComps.filter((c) => c.stage === "restricted").length
      : key === "logistics" ? overdueTasks + overdueSamplesCount
        : overdueTasks;
    const activeCount =
      key === "regulatory" ? activeComps.length
        : key === "logistics" ? activeSamples.length
          : key === "commercial" ? openOpps.length
            : open;
    let headline = "";
    if (key === "regulatory") {
      const top = activeComps[0];
      headline = top
        ? `${top.molecule ? `${top.molecule} ` : ""}${top.title}${top.currentStepTitle ? ` · ${top.currentStepTitle}` : ""}`
        : "暂无进行中的法规申报卷宗";
    } else if (key === "logistics") {
      const top = activeSamples[0];
      const parts: string[] = [];
      if (top) parts.push(`${top.molecule ? `[${top.molecule}] ` : ""}${top.title}${top.tracking ? ` (${top.tracking})` : ""}`);
      if (closedSamplesCount > 0) parts.push(`另 ${closedSamplesCount} 批已达`);
      headline = parts.length > 0 ? parts.join(" · ") : (openList[0]?.title ?? "当前无在途菌株/样品");
    } else if (key === "market_research") {
      headline = openList[0]?.title ?? "当前无在写调研，有新课题时记一条并贴云盘链接";
    } else if (key === "commercial") {
      headline = openList[0]?.title ?? `在推商机 ${openOpps.length} 个，当前无待办`;
    } else {
      const top = openList[0];
      const partners = [...new Set(openList.map((t) => t.partnerName).filter(Boolean))];
      const mols = [...new Set(openList.map((t) => t.molecule).filter(Boolean))];
      headline = top
        ? `${mols.length > 0 ? `[${mols.join("/")}] ` : ""}${top.title}${partners.length > 0 ? ` · ${partners.join("/")}` : ""}`
        : "当前无进行中任务";
    }
    return {
      key,
      openTasks: open,
      overdue,
      activeCount,
      closedSamplesCount: key === "logistics" ? closedSamplesCount : 0,
      headline,
    };
  });

  const chassisTasks = allTaskRows.filter((t) => !t.molecule);
  const chassisByTrack = (tk: string) => {
    const list = chassisTasks.filter((t) => normalizeTrack(t.track) === tk);
    return {
      open: list.filter((t) => !t.done).length,
      done: list.filter((t) => t.done).length,
      overdue: list.filter((t) => !t.done && isOverdueTask(t, today)).length,
    };
  };
  const pickRegSummary = (comps: typeof complianceEnriched, openRegTasks: number, overdueRegTasks: number) => {
    const primary = comps.find((c) => c.stage !== "completed") ?? comps[0] ?? null;
    const dates = comps.map((c) => c.nextDueDate).filter((x): x is string => x != null).sort();
    return {
      items: comps.length,
      stage: primary?.stage ?? null,
      currentStepTitle: primary?.currentStepTitle ?? null,
      nextDueDate: dates[0] ?? null,
      matDone: comps.reduce((s, c) => s + c.materialDone, 0),
      matTotal: comps.reduce((s, c) => s + c.materialTotal, 0),
      alerts: comps.reduce((s, c) => s + c.materialAlertCount, 0) + comps.filter((c) => c.stage === "restricted").length + overdueRegTasks,
      openTasks: openRegTasks,
    };
  };
  const chassisComps = complianceEnriched.filter((c) => !c.molecule);
  const chassisSamples = sampleRows.filter((s) => !s.molecule);
  const chassisReg = chassisByTrack("regulatory");
  const chassisRow = {
    molecule: "CHASSIS" as const,
    processDev: chassisByTrack("process_dev"),
    productDev: chassisByTrack("product_dev"),
    regulatory: pickRegSummary(chassisComps, chassisReg.open, chassisReg.overdue),
    logistics: {
      samplesTotal: chassisSamples.length,
      activeSamples: chassisSamples.filter((s) => !CLOSED_SAMPLE_STATUS.has(s.status)).length,
      openTasks: chassisByTrack("logistics").open,
      overdue: chassisByTrack("logistics").overdue,
    },
  };

  const moleculePipeline = [
    ...MOLECULE_KEYS.map((mol) => {
    const molTasks = allTaskRows.filter((t) => t.molecule === mol);
    const byTrack = (tk: string) => {
      const list = molTasks.filter((t) => normalizeTrack(t.track) === tk);
      return {
        open: list.filter((t) => !t.done).length,
        done: list.filter((t) => t.done).length,
        overdue: list.filter((t) => !t.done && isOverdueTask(t, today)).length,
      };
    };
    const molComps = complianceEnriched.filter((c) => c.molecule === mol);
    const regTasks = byTrack("regulatory");
    const molSamples = sampleRows.filter((s) => s.molecule === mol);
    const activeSamples = molSamples.filter((s) => !CLOSED_SAMPLE_STATUS.has(s.status)).length;
    const logTasks = byTrack("logistics");
    return {
      molecule: mol,
      processDev: byTrack("process_dev"),
      productDev: byTrack("product_dev"),
      regulatory: pickRegSummary(molComps, regTasks.open, regTasks.overdue),
      logistics: {
        samplesTotal: molSamples.length,
        activeSamples,
        openTasks: logTasks.open,
        overdue: logTasks.overdue,
      },
    };
  }),
    chassisRow,
  ];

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
    todayTasks,
    dueSoonTasks,
    activeWorkTasks: openTaskRows.filter((t) => normalizeTrack(t.track) !== "ceo").slice(0, 20),
    activeRfqs: rfqRows.map((r) => ({ ...r, supplierName: supFullNameMap.get(r.supplierId) ?? `供应商 #${r.supplierId}` })),
    activeSamples: activeSamples.map((s) => ({ ...s, supplierName: s.supplierId ? (supFullNameMap.get(s.supplierId) ?? null) : null })),
    todayEvents: todayEventRows,
    upcomingMilestones,
    staleOpportunities,
    staleSuppliers,
    staleAccounts,
    pendingSamples,
    pendingPayments,
    cash30d: {
      payableByCurrency,
      receivableByCurrency,
      upcoming: cash30dItems.slice(0, 8),
    },
    upcomingCompliance,
    overdueMaterials,
    upcomingMaterials,
    complianceProgress,
    staleDocs,
    waitingOnMe,
    waitingOnOthers,
    openRisks: openRiskRows,
    activeInvestors: {
      total: investorRows.length,
      stageCounts,
      items: activeInvestors,
    },
    recentFollowups,
    charts: {
      supplierByCategory,
      supplierByStage,
      supplierTotal: supplierRows.length,
      supplierActive: supplierRows.filter((s) => s.stage !== "completed" && s.stage !== "terminated").length,
      workstreamStats,
      moleculePipeline,
    },
  };
}
