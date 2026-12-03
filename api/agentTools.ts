/**
 * Personal Agent 全库工具集（只读查询全库 6,500+ 条记录 + 生成待确认步骤提案）
 */
import { desc, eq, inArray, like, or, sql } from "drizzle-orm";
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
  risks,
  notes,
  activity,
  followups,
  activities,
  samples,
  rfqs,
  suppliersQualityEvents,
  docs,
  paymentMilestones,
  complianceItems,
  complianceMaterials,
  researchReports,
} from "@db/schema";
import { normalizeComplianceStage } from "@contracts/crm";
import { addDays, dayFmt, mondayOf } from "./helpers";
import { planFromIntents, type PlanCtx } from "./plan";
import type { ChatToolDef } from "./lib/llm";
import type { LlmIntents } from "@contracts/commands";

export interface Citation {
  kind: string;
  id?: number;
  label: string;
  detail?: string;
}

const ALL_SCOPES = [
  "accounts", "opportunities", "suppliers", "investors",
  "contacts", "company_library", "funding_events", "tasks",
  "risks", "followups", "compliance",
  "research_reports", "docs", "rfqs", "samples",
] as const;

export async function searchWorkspace(query: string, scopes?: string[], limit = 10) {
  const db = getDb();
  const q = query.trim();
  const pat = `%${q}%`;
  const cap = Math.min(Math.max(limit, 1), 25);
  const active = new Set(scopes?.length ? scopes : ALL_SCOPES);
  const results: Record<string, unknown[]> = {};
  const citations: Citation[] = [];

  const tasksToRun: Promise<void>[] = [];

  if (active.has("accounts")) {
    tasksToRun.push(
      db
        .select({
          id: accounts.id,
          name: accounts.name,
          relationshipType: accounts.relationshipType,
          stage: accounts.stage,
          industry: accounts.industry,
          product: accounts.product,
          nextActionAt: accounts.nextActionAt,
          lastContactAt: accounts.lastContactAt,
        })
        .from(accounts)
        .where(
          or(
            like(accounts.name, pat),
            like(accounts.industry, pat),
            like(accounts.product, pat),
            like(accounts.cooperation, pat),
            like(accounts.memo, pat),
            like(accounts.tags, pat),
          ),
        )
        .limit(cap)
        .then((rows) => {
          results.accounts = rows;
          for (const r of rows.slice(0, 4)) {
            citations.push({ kind: "account", id: r.id, label: `客户 · ${r.name}`, detail: r.stage });
          }
        }),
    );
  }

  if (active.has("opportunities")) {
    tasksToRun.push(
      db
        .select({
          id: opportunities.id,
          accountId: opportunities.accountId,
          title: opportunities.title,
          stage: opportunities.stage,
          amountCny: opportunities.amountCny,
          nextActionDue: opportunities.nextActionDue,
        })
        .from(opportunities)
        .where(or(like(opportunities.title, pat), like(opportunities.memo, pat), like(opportunities.nextAction, pat)))
        .limit(cap)
        .then((rows) => {
          results.opportunities = rows;
          for (const r of rows.slice(0, 4)) {
            citations.push({ kind: "opportunity", id: r.id, label: `商机 · ${r.title}`, detail: r.stage });
          }
        }),
    );
  }

  if (active.has("suppliers")) {
    tasksToRun.push(
      db
        .select({
          id: suppliers.id,
          name: suppliers.name,
          category: suppliers.category,
          stage: suppliers.stage,
          location: suppliers.location,
          contactName: suppliers.contactName,
          ndaSigned: suppliers.ndaSigned,
        })
        .from(suppliers)
        .where(
          or(
            like(suppliers.name, pat),
            like(suppliers.category, pat),
            like(suppliers.location, pat),
            like(suppliers.memo, pat),
            like(suppliers.tags, pat),
          ),
        )
        .limit(cap)
        .then((rows) => {
          results.suppliers = rows;
          for (const r of rows.slice(0, 4)) {
            citations.push({ kind: "supplier", id: r.id, label: `供应商 · ${r.name}`, detail: r.stage });
          }
        }),
    );
  }

  if (active.has("investors")) {
    tasksToRun.push(
      db
        .select({
          id: investors.id,
          name: investors.name,
          firm: investors.firm,
          round: investors.round,
          stage: investors.stage,
          contactName: investors.contactName,
          tags: investors.tags,
        })
        .from(investors)
        .where(
          or(
            like(investors.name, pat),
            like(investors.firm, pat),
            like(investors.tags, pat),
            like(investors.memo, pat),
            like(investors.progressNote, pat),
          ),
        )
        .limit(cap)
        .then((rows) => {
          results.investors = rows;
          for (const r of rows.slice(0, 4)) {
            citations.push({ kind: "investor", id: r.id, label: `投资人 · ${r.name}`, detail: r.stage });
          }
        }),
    );
  }

  if (active.has("contacts")) {
    tasksToRun.push(
      db
        .select({
          id: contacts.id,
          name: contacts.name,
          accountId: contacts.accountId,
          affiliation: contacts.affiliation,
          title: contacts.title,
          roleType: contacts.roleType,
          outreachStage: contacts.outreachStage,
          tags: contacts.tags,
        })
        .from(contacts)
        .where(
          or(
            like(contacts.name, pat),
            like(contacts.affiliation, pat),
            like(contacts.title, pat),
            like(contacts.tags, pat),
            like(contacts.memo, pat),
          ),
        )
        .limit(cap)
        .then((rows) => {
          results.contacts = rows;
          for (const r of rows.slice(0, 4)) {
            citations.push({ kind: "contact", id: r.id, label: `人脉 · ${r.name}`, detail: r.affiliation ?? undefined });
          }
        }),
    );
  }

  if (active.has("company_library")) {
    tasksToRun.push(
      db
        .select({
          id: companyLibrary.id,
          name: companyLibrary.name,
          hq: companyLibrary.hq,
          industries: companyLibrary.industries,
          totalFundingUsd: companyLibrary.totalFundingUsd,
          lastFundingType: companyLibrary.lastFundingType,
        })
        .from(companyLibrary)
        .where(
          or(
            like(companyLibrary.name, pat),
            like(companyLibrary.industries, pat),
            like(companyLibrary.hq, pat),
            like(companyLibrary.description, pat),
          ),
        )
        .limit(cap)
        .then((rows) => {
          results.company_library = rows;
          for (const r of rows.slice(0, 3)) {
            citations.push({ kind: "company_library", id: r.id, label: `公司库 · ${r.name}`, detail: r.hq ?? undefined });
          }
        }),
    );
  }

  if (active.has("funding_events")) {
    tasksToRun.push(
      db
        .select({
          id: fundingEvents.id,
          companyName: fundingEvents.companyName,
          roundType: fundingEvents.roundType,
          announcedDate: fundingEvents.announcedDate,
          amountOriginal: fundingEvents.amountOriginal,
          leadInvestors: fundingEvents.leadInvestors,
        })
        .from(fundingEvents)
        .where(
          or(
            like(fundingEvents.companyName, pat),
            like(fundingEvents.leadInvestors, pat),
            like(fundingEvents.participants, pat),
          ),
        )
        .limit(cap)
        .then((rows) => {
          results.funding_events = rows;
        }),
    );
  }

  if (active.has("tasks")) {
    tasksToRun.push(
      db
        .select({ id: tasks.id, title: tasks.title, track: tasks.track, molecule: tasks.molecule, subTrack: tasks.subTrack, partnerName: tasks.partnerName, done: tasks.done, weekOf: tasks.weekOf, dueDate: tasks.dueDate, link: tasks.link })
        .from(tasks)
        .where(or(like(tasks.title, pat), like(tasks.molecule, pat), like(tasks.subTrack, pat), like(tasks.track, pat), like(tasks.partnerName, pat)))
        .orderBy(desc(tasks.id))
        .limit(cap)
        .then((rows) => {
          results.tasks = rows;
        }),
    );
  }

  if (active.has("risks")) {
    tasksToRun.push(
      db
        .select({ id: risks.id, title: risks.title, level: risks.level, resolved: risks.resolved, needFrom: risks.needFrom })
        .from(risks)
        .where(or(like(risks.title, pat), like(risks.detail, pat)))
        .limit(cap)
        .then((rows) => {
          results.risks = rows;
        }),
    );
  }

  if (active.has("followups")) {
    tasksToRun.push(
      db
        .select({ id: followups.id, entityType: followups.entityType, entityId: followups.entityId, title: followups.title, followDate: followups.followDate })
        .from(followups)
        .where(or(like(followups.title, pat), like(followups.note, pat)))
        .orderBy(desc(followups.followDate))
        .limit(cap)
        .then((rows) => {
          results.followups = rows;
        }),
    );
  }

  if (active.has("compliance")) {
    tasksToRun.push(
      db
        .select({ id: complianceItems.id, category: complianceItems.category, molecule: complianceItems.molecule, title: complianceItems.title, counterparty: complianceItems.counterparty, stage: complianceItems.stage, dueDate: complianceItems.dueDate })
        .from(complianceItems)
        .where(or(like(complianceItems.title, pat), like(complianceItems.molecule, pat), like(complianceItems.counterparty, pat), like(complianceItems.scopeRights, pat), like(complianceItems.memo, pat)))
        .limit(cap)
        .then((rows) => {
          results.compliance = rows;
          for (const r of rows.slice(0, 3)) {
            citations.push({ kind: "compliance", id: r.id, label: `合规/IP · ${r.title}`, detail: r.stage });
          }
        }),
    );
  }

  if (active.has("research_reports")) {
    tasksToRun.push(
      db
        .select({
          id: researchReports.id,
          title: researchReports.title,
          category: researchReports.category,
          topic: researchReports.topic,
          molecule: researchReports.molecule,
          sourceType: researchReports.sourceType,
          status: researchReports.status,
          reportDate: researchReports.reportDate,
          summary: researchReports.summary,
          driveUrl: researchReports.driveUrl,
        })
        .from(researchReports)
        .where(or(
          like(researchReports.title, pat),
          like(researchReports.topic, pat),
          like(researchReports.category, pat),
          like(researchReports.molecule, pat),
          like(researchReports.summary, pat),
          like(researchReports.tags, pat),
          like(researchReports.author, pat),
        ))
        .orderBy(desc(researchReports.reportDate), desc(researchReports.id))
        .limit(cap)
        .then((rows) => {
          results.research_reports = rows;
          for (const r of rows.slice(0, 4)) {
            citations.push({ kind: "research_report", id: r.id, label: `研究报告 · ${r.title}`, detail: r.topic ?? r.category });
          }
        }),
    );
  }

  if (active.has("docs")) {
    tasksToRun.push(
      db
        .select({
          id: docs.id,
          subjectType: docs.subjectType,
          subjectId: docs.subjectId,
          kind: docs.kind,
          title: docs.title,
          signStatus: docs.signStatus,
          signedAt: docs.signedAt,
          expiresAt: docs.expiresAt,
          url: docs.url,
          threadUrl: docs.threadUrl,
        })
        .from(docs)
        .where(or(like(docs.title, pat), like(docs.kind, pat), like(docs.signStatus, pat)))
        .orderBy(desc(docs.id))
        .limit(cap)
        .then((rows) => {
          results.docs = rows;
          for (const r of rows.slice(0, 4)) {
            citations.push({ kind: "doc", id: r.id, label: `合同/文档 · ${r.title}`, detail: r.signStatus ?? r.kind ?? undefined });
          }
        }),
    );
  }

  if (active.has("rfqs")) {
    tasksToRun.push(
      Promise.all([
        db.select().from(rfqs).orderBy(desc(rfqs.id)).limit(80),
        db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers),
      ]).then(([rfqRows, supRows]) => {
        const supMap = new Map(supRows.map((s) => [s.id, s.name]));
        const ql = q.toLowerCase();
        const matched = rfqRows
          .map((r) => ({
            id: r.id,
            supplierId: r.supplierId,
            supplierName: supMap.get(r.supplierId) ?? `供应商 #${r.supplierId}`,
            item: r.item,
            qty: r.qty,
            priceCny: r.priceCny,
            currency: r.currency,
            deliveryDays: r.deliveryDays,
            status: r.status,
            memo: r.memo,
          }))
          .filter((r) => `${r.supplierName} ${r.item} ${r.qty ?? ""} ${r.status} ${r.memo ?? ""}`.toLowerCase().includes(ql))
          .slice(0, cap);
        results.rfqs = matched;
        for (const r of matched.slice(0, 4)) {
          citations.push({ kind: "rfq", id: r.id, label: `询价比价 · ${r.supplierName} ${r.item}`, detail: r.priceCny ? `¥${r.priceCny}` : r.status });
        }
      }),
    );
  }

  if (active.has("samples")) {
    tasksToRun.push(
      db
        .select({
          id: samples.id,
          molecule: samples.molecule,
          direction: samples.direction,
          title: samples.title,
          status: samples.status,
          tracking: samples.tracking,
          sentAt: samples.sentAt,
          followUpAt: samples.followUpAt,
        })
        .from(samples)
        .where(or(like(samples.title, pat), like(samples.molecule, pat), like(samples.tracking, pat), like(samples.status, pat), like(samples.feedback, pat)))
        .orderBy(desc(samples.id))
        .limit(cap)
        .then((rows) => {
          results.samples = rows;
          for (const r of rows.slice(0, 3)) {
            citations.push({ kind: "sample", id: r.id, label: `样品/物流 · ${r.title}`, detail: r.status });
          }
        }),
    );
  }

  await Promise.all(tasksToRun);
  return { query: q, results, citations };
}

const trimText = (v: string | null | undefined, max = 400) =>
  v && v.length > max ? `${v.slice(0, max)}…` : (v ?? null);

export async function getEntityDossier(entityType: string, id: number) {
  const db = getDb();
  if (entityType === "account") {
    const [acc] = await db.select().from(accounts).where(eq(accounts.id, id)).limit(1);
    if (!acc) return { error: `未找到客户 id=${id}` };
    const [conRows, oppRows, samRows, actRows, folRows, docRows] = await Promise.all([
      db.select({ id: contacts.id, name: contacts.name, title: contacts.title, roleInDeal: contacts.roleInDeal, roleType: contacts.roleType, outreachStage: contacts.outreachStage }).from(contacts).where(eq(contacts.accountId, id)).limit(15),
      db.select({ id: opportunities.id, title: opportunities.title, stage: opportunities.stage, amountCny: opportunities.amountCny, nextAction: opportunities.nextAction, nextActionDue: opportunities.nextActionDue, updatedAt: opportunities.updatedAt }).from(opportunities).where(eq(opportunities.accountId, id)).limit(15),
      db.select({ id: samples.id, title: samples.title, status: samples.status, sentAt: samples.sentAt, followUpAt: samples.followUpAt }).from(samples).where(eq(samples.accountId, id)).limit(10),
      db.select({ id: activities.id, subjectType: activities.subjectType, kind: activities.kind, summary: activities.summary, happenedAt: activities.happenedAt, nextActionAt: activities.nextActionAt }).from(activities).where(eq(activities.subjectId, id)).orderBy(desc(activities.happenedAt)).limit(10),
      db.select({ id: followups.id, entityType: followups.entityType, title: followups.title, followDate: followups.followDate, note: followups.note }).from(followups).where(eq(followups.entityId, id)).orderBy(desc(followups.followDate)).limit(10),
      db.select({ id: docs.id, subjectType: docs.subjectType, title: docs.title, url: docs.url, kind: docs.kind, signStatus: docs.signStatus, expiresAt: docs.expiresAt, threadUrl: docs.threadUrl }).from(docs).where(eq(docs.subjectId, id)).limit(10),
    ]);
    return {
      account: {
        id: acc.id, name: acc.name, kind: acc.kind, relationshipType: acc.relationshipType,
        stage: acc.stage, industry: acc.industry, product: acc.product, source: acc.source,
        lastContactAt: acc.lastContactAt, nextActionAt: acc.nextActionAt,
        cooperation: trimText(acc.cooperation), tags: acc.tags, memo: trimText(acc.memo),
      },
      contacts: conRows,
      opportunities: oppRows,
      samples: samRows,
      activities: actRows.filter((a) => a.subjectType === "account").map((a) => ({ ...a, summary: trimText(a.summary, 300) })),
      followups: folRows.filter((f) => f.entityType === "account").map((f) => ({ ...f, note: trimText(f.note, 300) })),
      docs: docRows.filter((d) => d.subjectType === "account"),
    };
  }
  if (entityType === "supplier") {
    const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (!sup) return { error: `未找到供应商 id=${id}` };
    const [conRows, rfqRows, qeRows, folRows, docRows, payRows] = await Promise.all([
      db.select({ id: contacts.id, name: contacts.name, title: contacts.title, email: contacts.email, roleInDeal: contacts.roleInDeal }).from(contacts).where(eq(contacts.supplierId, id)).limit(15),
      db.select({ id: rfqs.id, item: rfqs.item, priceCny: rfqs.priceCny, currency: rfqs.currency, deliveryDays: rfqs.deliveryDays, validUntil: rfqs.validUntil, status: rfqs.status }).from(rfqs).where(eq(rfqs.supplierId, id)).limit(10),
      db.select({ id: suppliersQualityEvents.id, kind: suppliersQualityEvents.kind, summary: suppliersQualityEvents.summary, impact: suppliersQualityEvents.impact, createdAt: suppliersQualityEvents.createdAt }).from(suppliersQualityEvents).where(eq(suppliersQualityEvents.supplierId, id)).limit(10),
      db.select({ id: followups.id, entityType: followups.entityType, title: followups.title, followDate: followups.followDate, note: followups.note }).from(followups).where(eq(followups.entityId, id)).orderBy(desc(followups.followDate)).limit(10),
      db.select({ id: docs.id, subjectType: docs.subjectType, title: docs.title, url: docs.url, kind: docs.kind, signStatus: docs.signStatus, expiresAt: docs.expiresAt, threadUrl: docs.threadUrl }).from(docs).where(eq(docs.subjectId, id)).limit(10),
      db.select({ id: paymentMilestones.id, subjectType: paymentMilestones.subjectType, title: paymentMilestones.title, amount: paymentMilestones.amount, currency: paymentMilestones.currency, dueDate: paymentMilestones.dueDate, invoiceStatus: paymentMilestones.invoiceStatus, paidStatus: paymentMilestones.paidStatus }).from(paymentMilestones).where(eq(paymentMilestones.subjectId, id)).limit(15),
    ]);
    return {
      supplier: {
        id: sup.id, name: sup.name, category: sup.category, stage: sup.stage,
        location: sup.location, contactName: sup.contactName, contactEmail: sup.contactEmail,
        ndaSigned: sup.ndaSigned, risk: sup.risk, singleSource: sup.singleSource,
        amountCny: sup.amountCny, currency: sup.currency, nextAction: sup.nextAction,
        nextActionDue: sup.nextActionDue, waitingOn: sup.waitingOn, waitingWho: sup.waitingWho,
        tags: sup.tags, memo: trimText(sup.memo),
      },
      contacts: conRows,
      rfqs: rfqRows,
      qualityEvents: qeRows,
      followups: folRows.filter((f) => f.entityType === "supplier").map((f) => ({ ...f, note: trimText(f.note, 300) })),
      docs: docRows.filter((d) => d.subjectType === "supplier"),
      payments: payRows.filter((p) => p.subjectType === "supplier"),
    };
  }
  if (entityType === "investor") {
    const [inv] = await db.select().from(investors).where(eq(investors.id, id)).limit(1);
    if (!inv) return { error: `未找到投资人 id=${id}` };
    const folRows = await db
      .select({ id: followups.id, entityType: followups.entityType, title: followups.title, followDate: followups.followDate, note: followups.note })
      .from(followups)
      .where(eq(followups.entityId, id))
      .orderBy(desc(followups.followDate))
      .limit(10);
    return {
      investor: {
        id: inv.id, name: inv.name, firm: inv.firm, round: inv.round, stage: inv.stage,
        contactName: inv.contactName, lastContactAt: inv.lastContactAt,
        nextAction: inv.nextAction, progressNote: trimText(inv.progressNote),
        tags: inv.tags, memo: trimText(inv.memo),
      },
      followups: folRows.filter((f) => f.entityType === "investor").map((f) => ({ ...f, note: trimText(f.note, 300) })),
    };
  }
  if (entityType === "contact") {
    const [con] = await db.select().from(contacts).where(eq(contacts.id, id)).limit(1);
    if (!con) return { error: `未找到人脉 id=${id}` };
    const folRows = await db
      .select({ id: followups.id, entityType: followups.entityType, title: followups.title, followDate: followups.followDate, note: followups.note })
      .from(followups)
      .where(eq(followups.entityId, id))
      .orderBy(desc(followups.followDate))
      .limit(10);
    return {
      contact: {
        id: con.id, name: con.name, accountId: con.accountId, affiliation: con.affiliation,
        title: con.title, roleType: con.roleType, roleInDeal: con.roleInDeal,
        outreachStage: con.outreachStage, tags: con.tags, memo: trimText(con.memo),
      },
      followups: folRows.filter((f) => f.entityType === "contact").map((f) => ({ ...f, note: trimText(f.note, 300) })),
    };
  }
  if (entityType === "company_library") {
    const [comp] = await db.select().from(companyLibrary).where(eq(companyLibrary.id, id)).limit(1);
    if (!comp) return { error: `未找到公司库记录 id=${id}` };
    const evRows = await db
      .select({ id: fundingEvents.id, roundType: fundingEvents.roundType, announcedDate: fundingEvents.announcedDate, amountOriginal: fundingEvents.amountOriginal, leadInvestors: fundingEvents.leadInvestors })
      .from(fundingEvents)
      .where(eq(fundingEvents.companyId, id))
      .orderBy(desc(fundingEvents.announcedDate))
      .limit(15);
    return {
      company: {
        id: comp.id, name: comp.name, hq: comp.hq, industries: comp.industries,
        totalFundingUsd: comp.totalFundingUsd, lastFundingType: comp.lastFundingType,
        description: trimText(comp.description, 500),
      },
      fundingEvents: evRows,
    };
  }
  return { error: `不支持的 entityType: ${entityType}` };
}

export async function aggregateStats(dimension: string) {
  const db = getDb();
  if (dimension === "investor_stage") {
    return db.select({ stage: investors.stage, count: sql<number>`count(*)` }).from(investors).groupBy(investors.stage);
  }
  if (dimension === "supplier_category") {
    return db
      .select({ category: suppliers.category, stage: suppliers.stage, count: sql<number>`count(*)` })
      .from(suppliers)
      .groupBy(suppliers.category, suppliers.stage);
  }
  if (dimension === "opportunity_stage") {
    return db
      .select({
        stage: opportunities.stage,
        count: sql<number>`count(*)`,
        amount: sql<string>`coalesce(sum(${opportunities.amountCny}), 0)`,
      })
      .from(opportunities)
      .groupBy(opportunities.stage);
  }
  if (dimension === "account_stage") {
    return db
      .select({ type: accounts.relationshipType, stage: accounts.stage, count: sql<number>`count(*)` })
      .from(accounts)
      .groupBy(accounts.relationshipType, accounts.stage);
  }
  if (dimension === "research_category") {
    return db
      .select({ category: researchReports.category, molecule: researchReports.molecule, count: sql<number>`count(*)` })
      .from(researchReports)
      .groupBy(researchReports.category, researchReports.molecule);
  }
  return db
    .select({ roleType: contacts.roleType, outreachStage: contacts.outreachStage, count: sql<number>`count(*)` })
    .from(contacts)
    .groupBy(contacts.roleType, contacts.outreachStage);
}

/** 按分子一次性聚合跨表全景：任务 + 询价比价 + 合同文档 + 付款节点 + 法规卷宗(含进度) + 样品物流 + 研究报告 */
export async function getMoleculeDossier(rawMolecule: string) {
  const mol = (["bLF", "hOPN", "BLG", "CHASSIS"].includes(rawMolecule) ? rawMolecule : "BLG") as "bLF" | "hOPN" | "BLG" | "CHASSIS";
  const db = getDb();
  const kwRe = mol === "BLG" ? /blg|乳球蛋白/i
    : mol === "hOPN" ? /opn|骨桥蛋白/i
      : mol === "bLF" ? /\bblf\b|乳铁蛋白|lactoferrin/i
        : /ag11|菌株|黑曲霉|strain|chassis/i;
  const [taskRows, rfqRows, docRows, payRows, compRows, matRows, sampleRows, supRows, reportRows] = await Promise.all([
    db.select().from(tasks).orderBy(desc(tasks.id)).limit(120),
    db.select().from(rfqs).orderBy(desc(rfqs.id)).limit(120),
    db.select().from(docs).orderBy(desc(docs.id)).limit(200),
    db.select().from(paymentMilestones).orderBy(desc(paymentMilestones.id)).limit(120),
    db.select().from(complianceItems).orderBy(desc(complianceItems.id)).limit(60),
    db.select().from(complianceMaterials).limit(200),
    db.select().from(samples).orderBy(desc(samples.id)).limit(120),
    db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers),
    db.select().from(researchReports).orderBy(desc(researchReports.reportDate), desc(researchReports.id)).limit(150),
  ]);
  const supMap = new Map(supRows.map((s) => [s.id, s.name]));
  const molTasks = taskRows
    .filter((t) => (mol === "CHASSIS" ? !t.molecule : t.molecule === mol))
    .map((t) => ({ id: t.id, title: t.title, track: t.track, subTrack: t.subTrack, partnerName: t.partnerName, done: t.done, dueDate: t.dueDate, link: t.link }));
  const molComps = compRows
    .filter((c) => (mol === "CHASSIS" ? !c.molecule : c.molecule === mol))
    .map((c) => {
      const mats = matRows.filter((m) => m.complianceId === c.id && m.status !== "na");
      const done = mats.filter((m) => m.status === "done").length;
      const open = mats.filter((m) => m.status !== "done");
      const cur = open.find((m) => m.status === "in_progress") ?? open[0] ?? null;
      return { id: c.id, title: c.title, counterparty: c.counterparty, stage: normalizeComplianceStage(c.stage), doneSteps: done, totalSteps: mats.length, currentStep: cur?.title ?? null, dueDate: cur?.dueDate ?? c.dueDate };
    });
  const molCompIds = new Set(molComps.map((c) => c.id));
  const molRfqs = rfqRows
    .filter((r) => kwRe.test(`${r.item} ${r.memo ?? ""}`))
    .map((r) => ({ id: r.id, supplier: supMap.get(r.supplierId) ?? `#${r.supplierId}`, item: r.item, priceCny: r.priceCny, currency: r.currency, status: r.status, memo: trimText(r.memo, 160) }));
  const matchedSupIds = new Set(molRfqs.map((r) => rfqRows.find((x) => x.id === r.id)?.supplierId).filter((x): x is number => x != null));
  const molDocs = docRows
    .filter((d) => (d.subjectType === "compliance" && molCompIds.has(d.subjectId)) || kwRe.test(d.title))
    .map((d) => ({ id: d.id, kind: d.kind, title: d.title, signStatus: d.signStatus, url: d.url, threadUrl: d.threadUrl }));
  for (const d of docRows) {
    if (d.subjectType === "supplier" && kwRe.test(d.title)) matchedSupIds.add(d.subjectId);
  }
  const molPayments = payRows
    .filter((p) => kwRe.test(`${p.title} ${p.dueCondition ?? ""}`) || (p.subjectType === "supplier" && matchedSupIds.has(p.subjectId)))
    .map((p) => ({ id: p.id, title: p.title, amount: p.amount, currency: p.currency, paidStatus: p.paidStatus, dueDate: p.dueDate, dueCondition: p.dueCondition }));
  const molSamples = sampleRows
    .filter((s) => (mol === "CHASSIS" ? !s.molecule : s.molecule === mol))
    .map((s) => ({ id: s.id, direction: s.direction, title: s.title, status: s.status, tracking: s.tracking, sentAt: s.sentAt }));
  const molReports = reportRows
    .filter((r) => r.status !== "archived" && (r.molecule === mol || (r.molecule === "MULTI" && kwRe.test(`${r.title} ${r.summary ?? ""} ${r.topic ?? ""}`))))
    .slice(0, 15)
    .map((r) => ({ id: r.id, category: r.category, topic: r.topic, title: r.title, reportDate: r.reportDate, summary: trimText(r.summary, 140), driveUrl: r.driveUrl }));
  return { molecule: mol, tasks: molTasks, rfqs: molRfqs, docs: molDocs, payments: molPayments, compliances: molComps, samples: molSamples, researchReports: molReports };
}

/** 按意图列表动态从数据库加载被引用的精准实体 ID（彻底绕开 300 条上限），组装为待确认步骤 */
export async function proposeActions(intentsInput: LlmIntents["intents"]) {
  const intents = intentsInput ?? [];
  const db = getDb();
  const mon = mondayOf(new Date());
  const [prevW, thisW, nextW] = [dayFmt(addDays(mon, -7)), dayFmt(mon), dayFmt(addDays(mon, 7))];
  const todayStr = dayFmt(new Date());

  const accIds = new Set<number>();
  const oppIds = new Set<number>();
  const supIds = new Set<number>();
  const invIds = new Set<number>();
  const conIds = new Set<number>();
  const payIds = new Set<number>();
  const compIds = new Set<number>();
  const matIds = new Set<number>();

  for (const it of intents) {
    if ("accountId" in it && typeof it.accountId === "number") accIds.add(it.accountId);
    if ("supplierId" in it && typeof it.supplierId === "number") supIds.add(it.supplierId);
    if ("opportunityId" in it && typeof it.opportunityId === "number") oppIds.add(it.opportunityId);
    if ("complianceId" in it && typeof it.complianceId === "number") compIds.add(it.complianceId);
    if (it.kind === "opp.stage") oppIds.add(it.id);
    if (it.kind === "investor.stage") invIds.add(it.id);
    if (it.kind === "supplier.stage") supIds.add(it.id);
    if (it.kind === "contact.outreach") conIds.add(it.id);
    if (it.kind === "payment.update") payIds.add(it.id);
    if (it.kind === "compliance.material.status") matIds.add(it.id);
    if (it.kind === "activity.log" || it.kind === "payment.create" || it.kind === "doc.create") {
      if (it.subjectType === "account") accIds.add(it.subjectId);
      if (it.subjectType === "opportunity") oppIds.add(it.subjectId);
      if (it.subjectType === "supplier") supIds.add(it.subjectId);
      if (it.subjectType === "compliance") compIds.add(it.subjectId);
    }
    if (it.kind === "followup.log") {
      if (it.entityType === "account") accIds.add(it.entityId);
      if (it.entityType === "supplier") supIds.add(it.entityId);
      if (it.entityType === "investor") invIds.add(it.entityId);
      if (it.entityType === "contact") conIds.add(it.entityId);
    }
  }

  const [taskRows, riskRows, noteRows, actRows, accRows, oppRows, supRows, invRows, conRows, payRows, compRows, matRows] = await Promise.all([
    db.select().from(tasks).where(inArray(tasks.weekOf, [prevW, thisW, nextW])),
    db.select().from(risks),
    db.select().from(notes),
    db.select().from(activity).where(eq(activity.day, todayStr)).limit(1),
    accIds.size ? db.select({ id: accounts.id, name: accounts.name }).from(accounts).where(inArray(accounts.id, [...accIds])) : [],
    oppIds.size
      ? db.select({ id: opportunities.id, title: opportunities.title, accountId: opportunities.accountId, stage: opportunities.stage }).from(opportunities).where(inArray(opportunities.id, [...oppIds]))
      : [],
    supIds.size ? db.select({ id: suppliers.id, name: suppliers.name, stage: suppliers.stage }).from(suppliers).where(inArray(suppliers.id, [...supIds])) : [],
    invIds.size ? db.select({ id: investors.id, name: investors.name, stage: investors.stage }).from(investors).where(inArray(investors.id, [...invIds])) : [],
    conIds.size ? db.select({ id: contacts.id, name: contacts.name, outreachStage: contacts.outreachStage }).from(contacts).where(inArray(contacts.id, [...conIds])) : [],
    payIds.size ? db.select({ id: paymentMilestones.id, title: paymentMilestones.title, invoiceStatus: paymentMilestones.invoiceStatus, paidStatus: paymentMilestones.paidStatus, dueDate: paymentMilestones.dueDate }).from(paymentMilestones).where(inArray(paymentMilestones.id, [...payIds])) : [],
    compIds.size ? db.select({ id: complianceItems.id, title: complianceItems.title }).from(complianceItems).where(inArray(complianceItems.id, [...compIds])) : [],
    matIds.size ? db.select({ id: complianceMaterials.id, complianceId: complianceMaterials.complianceId, title: complianceMaterials.title, status: complianceMaterials.status, dueDate: complianceMaterials.dueDate }).from(complianceMaterials).where(inArray(complianceMaterials.id, [...matIds])) : [],
  ]);

  const ctx: PlanCtx = {
    today: todayStr,
    allowedWeeks: [prevW, thisW, nextW],
    tasks: taskRows.map((t) => ({
      id: t.id,
      title: t.title,
      weekOf: t.weekOf,
      track: t.track as PlanCtx["tasks"][number]["track"],
      priority: t.priority,
      done: t.done,
      dueDate: t.dueDate,
      link: t.link,
      sortOrder: t.sortOrder,
      completedDay: t.completedDay,
    })),
    risks: riskRows.map((r) => ({
      id: r.id,
      title: r.title,
      detail: r.detail,
      needFrom: r.needFrom,
      level: r.level,
      resolved: r.resolved,
    })),
    notes: noteRows.map((n) => ({ id: n.id, content: n.content, sortOrder: n.sortOrder })),
    activityToday: actRows[0] ? { minutes: actRows[0].offworkMin } : null,
    accounts: accRows,
    opportunities: oppRows,
    suppliers: supRows,
    investors: invRows,
    contacts: conRows,
    payments: payRows,
    compliances: compRows,
    complianceMaterials: matRows,
  };

  return planFromIntents(JSON.stringify({ intents }), ctx);
}

export const AGENT_TOOL_DEFS: ChatToolDef[] = [
  {
    type: "function",
    function: {
      name: "search_workspace",
      description: "全文检索客户、商机、供应商、投资人、人脉、公司库、融资事件、任务、风险、跟进、法规合规、研究报告(research_reports，含核心结论与云盘链接)、合同/报价台账(docs)、询价比价(rfqs)、样品物流(samples)。查任何公司/分子/报告/合同/报价时先调它。",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "搜索关键词（公司名/分子名/专题/人名/关键词）" },
          scopes: { type: "array", items: { type: "string" }, description: "可选范围：accounts,opportunities,suppliers,investors,contacts,company_library,funding_events,tasks,risks,followups,compliance,research_reports,docs,rfqs,samples" },
          limit: { type: "number", description: "每类返回上限，默认 10" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_molecule_dossier",
      description: "按核心分子（bLF / hOPN / BLG / CHASSIS 菌株底盘）一次性拉取跨表全景：在推任务、询价比价、关联合同报价单、付款节点、法规申报15步进度、样品物流与关联研究报告（带云盘直达链）。",
      parameters: {
        type: "object",
        properties: {
          molecule: { type: "string", enum: ["bLF", "hOPN", "BLG", "CHASSIS"], description: "核心分子或菌株底盘" },
        },
        required: ["molecule"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_entity_dossier",
      description: "读取某条客户/供应商/投资人/人脉/公司库记录的完整档案（含联系人、商机、样品、询价、质量事件、跟进时间线、外链文档）。",
      parameters: {
        type: "object",
        properties: {
          entityType: { type: "string", enum: ["account", "supplier", "investor", "contact", "company_library"] },
          id: { type: "number" },
        },
        required: ["entityType", "id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "aggregate_stats",
      description: "按维度聚合统计（investor_stage / supplier_category / opportunity_stage / account_stage / contact_role / research_category）。",
      parameters: {
        type: "object",
        properties: {
          dimension: { type: "string", enum: ["investor_stage", "supplier_category", "opportunity_stage", "account_stage", "contact_role", "research_category"] },
        },
        required: ["dimension"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_daily_briefing",
      description: "获取今日最新简报：逾期任务、本周待办、今日日程、临近里程碑、停滞商机、待回访样品、风险阻塞与最近跟进。",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_actions",
      description: [
        "将修改数据库的意图展开为待用户点击确认的步骤卡片（只预览不落库）。每条 intent 必须用 kind 字段指定操作类型，字段名严格如下：",
        "1) 记录沟通/跟进：{\"kind\":\"followup.log\",\"entityType\":\"account|supplier|investor|contact\",\"entityId\":数字ID,\"title\":\"摘要\",\"followDate\":\"YYYY-MM-DD(可选)\",\"note\":\"备注(可选)\",\"nextActionAt\":\"YYYY-MM-DD(可选)\",\"createTask\":true|false}",
        "2) 新建任务：{\"kind\":\"task.create\",\"title\":\"标题\",\"weekOf\":\"本周/上周/下周的周一YYYY-MM-DD\",\"track\":\"market_research|process_dev|product_dev|regulatory|commercial|logistics|ceo\",\"molecule\":\"bLF|hOPN|BLG(可选)\",\"subTrack\":\"lab_scale|pilot_scale|purification|bioactivity|cell_assay等(可选)\",\"priority\":0|1|2,\"dueDate\":\"YYYY-MM-DD(可选)\"}",
        "3) 完成/修改/删除/结转任务：task.done(id,done)、task.update(id,patch:{title?,track?,priority?,dueDate?})、task.remove(id)、task.carry(id,targetWeekOf)",
        "4) 推进阶段：opp.stage(id,stage,lostReason?)、investor.stage(id,stage,progressNote?,nextAction?)、supplier.stage(id,stage,ndaSigned?,memo?)、contact.outreach(id,outreachStage,memo?)",
        "5) 风险/日程/里程碑/便签：risk.create(title,level,detail?,needFrom?)、risk.resolve(id,resolved)、event.create(date,title,category?,startMin?,endMin?,location?)、milestone.create(title,targetDate)、note.create(content)",
        "6) 付款/合规材料/协议：payment.create(subjectType,subjectId,title,amount?,currency?,dueDate?,invoiceStatus?,paidStatus?)、payment.update(id,invoiceStatus?,paidStatus?,dueDate?)、compliance.create(category?,title,counterparty?,stage?,dueDate?,owner?,scopeRights?)、compliance.material.add(complianceId,title,owner?,status?,dueDate?,docUrl?)、compliance.material.status(id,status,dueDate?,note?)、doc.create(subjectType,subjectId,title,docKind?,signStatus?,expiresAt?,url?)",
      ].join("\n"),
      parameters: {
        type: "object",
        properties: {
          intents: {
            type: "array",
            description: "操作意图数组。切记使用 kind（不要写成 intent 或 type）和 entityId（不要写成 accountId，followup.log 用 entityType + entityId）。",
            items: {
              type: "object",
              properties: {
                kind: {
                  type: "string",
                  enum: [
                    "followup.log", "task.create", "task.done", "task.update", "task.remove", "task.carry",
                    "opp.stage", "investor.stage", "supplier.stage", "contact.outreach",
                    "risk.create", "risk.resolve", "risk.remove", "event.create", "milestone.create",
                    "note.create", "note.remove", "account.create", "contact.add", "opp.create",
                    "activity.log", "supplier.create", "sample.create", "supplier.rfq", "supplier.event",
                    "payment.create", "payment.update", "compliance.create",
                    "compliance.material.add", "compliance.material.status", "doc.create",
                  ],
                },
                entityType: { type: "string", enum: ["account", "supplier", "investor", "contact"] },
                entityId: { type: "number" },
                id: { type: "number" },
                title: { type: "string" },
                followDate: { type: "string" },
                note: { type: ["string", "null"] },
                nextActionAt: { type: ["string", "null"] },
                createTask: { type: "boolean" },
                weekOf: { type: "string" },
                track: { type: "string", enum: ["market_research", "process_dev", "product_dev", "regulatory", "commercial", "logistics", "strain_dev", "bd", "research", "supplier", "ceo"] },
                molecule: { type: ["string", "null"], enum: ["bLF", "hOPN", "BLG", null] },
                subTrack: { type: ["string", "null"] },
                priority: { type: "number" },
                dueDate: { type: ["string", "null"] },
                done: { type: "boolean" },
                stage: { type: "string" },
                outreachStage: { type: "string" },
                content: { type: "string" },
                date: { type: "string" },
                targetDate: { type: "string" },
              },
              required: ["kind"],
            },
          },
        },
        required: ["intents"],
      },
    },
  },
];
