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
} from "@db/schema";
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
  "risks", "followups",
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
        .select({ id: tasks.id, title: tasks.title, track: tasks.track, done: tasks.done, weekOf: tasks.weekOf, dueDate: tasks.dueDate })
        .from(tasks)
        .where(like(tasks.title, pat))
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

  await Promise.all(tasksToRun);
  return { query: q, results, citations };
}

export async function getEntityDossier(entityType: string, id: number) {
  const db = getDb();
  if (entityType === "account") {
    const [acc] = await db.select().from(accounts).where(eq(accounts.id, id)).limit(1);
    if (!acc) return { error: `未找到客户 id=${id}` };
    const [conRows, oppRows, samRows, actRows, folRows, docRows] = await Promise.all([
      db.select().from(contacts).where(eq(contacts.accountId, id)),
      db.select().from(opportunities).where(eq(opportunities.accountId, id)),
      db.select().from(samples).where(eq(samples.accountId, id)),
      db.select().from(activities).where(eq(activities.subjectId, id)).orderBy(desc(activities.happenedAt)).limit(15),
      db.select().from(followups).where(eq(followups.entityId, id)).orderBy(desc(followups.followDate)).limit(15),
      db.select().from(docs).where(eq(docs.subjectId, id)).limit(20),
    ]);
    return {
      account: acc,
      contacts: conRows,
      opportunities: oppRows,
      samples: samRows,
      activities: actRows.filter((a) => a.subjectType === "account"),
      followups: folRows.filter((f) => f.entityType === "account"),
      docs: docRows.filter((d) => d.subjectType === "account"),
    };
  }
  if (entityType === "supplier") {
    const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (!sup) return { error: `未找到供应商 id=${id}` };
    const [rfqRows, qeRows, folRows, docRows] = await Promise.all([
      db.select().from(rfqs).where(eq(rfqs.supplierId, id)),
      db.select().from(suppliersQualityEvents).where(eq(suppliersQualityEvents.supplierId, id)),
      db.select().from(followups).where(eq(followups.entityId, id)).orderBy(desc(followups.followDate)).limit(15),
      db.select().from(docs).where(eq(docs.subjectId, id)).limit(20),
    ]);
    return {
      supplier: sup,
      rfqs: rfqRows,
      qualityEvents: qeRows,
      followups: folRows.filter((f) => f.entityType === "supplier"),
      docs: docRows.filter((d) => d.subjectType === "supplier"),
    };
  }
  if (entityType === "investor") {
    const [inv] = await db.select().from(investors).where(eq(investors.id, id)).limit(1);
    if (!inv) return { error: `未找到投资人 id=${id}` };
    const folRows = await db
      .select()
      .from(followups)
      .where(eq(followups.entityId, id))
      .orderBy(desc(followups.followDate))
      .limit(15);
    return { investor: inv, followups: folRows.filter((f) => f.entityType === "investor") };
  }
  if (entityType === "contact") {
    const [con] = await db.select().from(contacts).where(eq(contacts.id, id)).limit(1);
    if (!con) return { error: `未找到人脉 id=${id}` };
    const folRows = await db
      .select()
      .from(followups)
      .where(eq(followups.entityId, id))
      .orderBy(desc(followups.followDate))
      .limit(15);
    return { contact: con, followups: folRows.filter((f) => f.entityType === "contact") };
  }
  if (entityType === "company_library") {
    const [comp] = await db.select().from(companyLibrary).where(eq(companyLibrary.id, id)).limit(1);
    if (!comp) return { error: `未找到公司库记录 id=${id}` };
    const evRows = await db
      .select()
      .from(fundingEvents)
      .where(eq(fundingEvents.companyId, id))
      .orderBy(desc(fundingEvents.announcedDate));
    return { company: comp, fundingEvents: evRows };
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
  return db
    .select({ roleType: contacts.roleType, outreachStage: contacts.outreachStage, count: sql<number>`count(*)` })
    .from(contacts)
    .groupBy(contacts.roleType, contacts.outreachStage);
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

  for (const it of intents) {
    if ("accountId" in it && typeof it.accountId === "number") accIds.add(it.accountId);
    if ("supplierId" in it && typeof it.supplierId === "number") supIds.add(it.supplierId);
    if ("opportunityId" in it && typeof it.opportunityId === "number") oppIds.add(it.opportunityId);
    if (it.kind === "opp.stage") oppIds.add(it.id);
    if (it.kind === "investor.stage") invIds.add(it.id);
    if (it.kind === "supplier.stage") supIds.add(it.id);
    if (it.kind === "contact.outreach") conIds.add(it.id);
    if (it.kind === "activity.log") {
      if (it.subjectType === "account") accIds.add(it.subjectId);
      if (it.subjectType === "opportunity") oppIds.add(it.subjectId);
    }
    if (it.kind === "followup.log") {
      if (it.entityType === "account") accIds.add(it.entityId);
      if (it.entityType === "supplier") supIds.add(it.entityId);
      if (it.entityType === "investor") invIds.add(it.entityId);
      if (it.entityType === "contact") conIds.add(it.entityId);
    }
  }

  const [taskRows, riskRows, noteRows, actRows, accRows, oppRows, supRows, invRows, conRows] = await Promise.all([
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
  ]);

  const ctx: PlanCtx = {
    today: todayStr,
    allowedWeeks: [prevW, thisW, nextW],
    tasks: taskRows.map((t) => ({
      id: t.id,
      title: t.title,
      weekOf: t.weekOf,
      track: t.track,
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
  };

  return planFromIntents(JSON.stringify({ intents }), ctx);
}

export const AGENT_TOOL_DEFS: ChatToolDef[] = [
  {
    type: "function",
    function: {
      name: "search_workspace",
      description: "全文检索客户、商机、供应商、投资人、人脉、行业公司库、融资事件、任务、风险和跟进记录。查任何公司/人/基金时先调它。",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "搜索关键词（公司名/人名/关键词）" },
          scopes: { type: "array", items: { type: "string" }, description: "可选范围：accounts,opportunities,suppliers,investors,contacts,company_library,funding_events,tasks,risks,followups" },
          limit: { type: "number", description: "每类返回上限，默认 10" },
        },
        required: ["query"],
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
      description: "按维度聚合统计（investor_stage / supplier_category / opportunity_stage / account_stage / contact_role）。",
      parameters: {
        type: "object",
        properties: {
          dimension: { type: "string", enum: ["investor_stage", "supplier_category", "opportunity_stage", "account_stage", "contact_role"] },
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
      description: "将修改数据库的意图展开为待用户点击确认的步骤卡片（只预览不落库）。新增或修改任务、跟进、阶段、日程、风险前调用。",
      parameters: {
        type: "object",
        properties: {
          intents: { type: "array", description: "符合白名单的 intent 数组（如 task.create / followup.log / opp.stage / investor.stage / supplier.stage / contact.outreach 等）" },
        },
        required: ["intents"],
      },
    },
  },
];
