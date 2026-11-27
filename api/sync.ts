/**
 * Google Sheets 双向同步接口（v1，服务端侧）
 * 调用方 = Google Apps Script（跑在谷歌侧，能访问公网我们的 HTTPS）。
 * 鉴权：请求头 Authorization: Bearer <SYNC_TOKEN>（与运行环境 SYNC_TOKEN 一致）。
 *
 * 协议：
 *  GET  /api/sync/fetch?since=<ISO>  → 返回 3 张关系表增量（updatedAt > since）全部映射字段
 *  POST /api/sync/commit             → { upserts: [...] } 把表格里改/增的行写回系统
 * 映射：系统内英文 code ↔ 表格中文文案（阶段/类型/类别/风险等），人眼友好、机器可逆。
 * v1 规则：不开放删除；按 wtc_id 认行；wtc_id 为空 = 新建。
 */
import type { Hono, Context } from "hono";
import type { HttpBindings } from "@hono/node-server";
import { asc, eq, gte } from "drizzle-orm";
import { getDb } from "./queries/connection";
import {
  accounts,
  suppliers,
  investors,
} from "@db/schema";
import { STAGE_LABELS } from "@contracts/crm";
import { env } from "./lib/env";

/* ---------------- 中英映射 ---------------- */
const TYPE_ZH: Record<string, string> = {
  client: "客户", consultant: "顾问", partner: "合作方", supplier: "供应商", investor: "投资人",
};
const TYPE_KEY: Record<string, string> = Object.fromEntries(Object.entries(TYPE_ZH).map(([k, v]) => [v, k]));
const KIND_ZH: Record<string, string> = { company: "企业", institute: "研究院所", lab: "实验室", government: "政府", other: "其他" };
const CATEGORY_ZH: Record<string, string> = {
  gene_synthesis: "基因合成", primer: "引物", sequencing: "测序", reagent: "试剂",
  consumable: "耗材", equipment: "设备", cdmo: "CDMO", logistics: "物流", other: "其他",
  cro_cmo: "仪器CRO/CMO", wet_lab: "湿实验", process_dev: "小试工艺开发",
};
const RISK_ZH: Record<string, string> = { H: "高", M: "中", L: "低" };
const RISK_KEY: Record<string, string> = { 高: "H", 中: "M", 低: "L" };
const CATEGORY_KEY: Record<string, string> = Object.fromEntries(Object.entries(CATEGORY_ZH).map(([k, v]) => [v, k]));
const KIND_KEY: Record<string, string> = Object.fromEntries(Object.entries(KIND_ZH).map(([k, v]) => [v, k]));

function labelsOf(typeKey: string): Record<string, string> {
  return (STAGE_LABELS as Record<string, Record<string, string>>)[typeKey] ?? {};
}
function stageToZh(typeKey: string, key: string): string {
  return labelsOf(typeKey)[key] ?? key;
}
function stageFromZh(typeKey: string, v: string | null | undefined): string {
  const s = (v ?? "").trim();
  if (!s) return "";
  const lab = labelsOf(typeKey);
  for (const [k, zh] of Object.entries(lab)) if (zh === s) return k;
  return s; // 已是 code 则原样返回，让 DB 枚举兜底
}

/* ---------------- 鉴权 ---------------- */
function authed(c: Context): boolean {
  const t = c.req.header("authorization")?.replace(/^Bearer\s+/i, "") ?? c.req.header("x-sync-token") ?? "";
  return env.syncToken !== "" && t === env.syncToken;
}
function deny(c: Context) {
  return c.json({ ok: false, error: "同步令牌无效或未配置" }, 401);
}
const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : null);

function accRow(a: typeof accounts.$inferSelect) {
  const typeKey = a.relationshipType;
  return {
    wtc_id: a.id,
    type: TYPE_ZH[typeKey] ?? typeKey,
    name: a.name,
    kind: KIND_ZH[a.kind] ?? a.kind,
    industry: a.industry,
    stage: stageToZh(typeKey, a.stage),
    website: a.website,
    location: a.location,
    source: a.source,
    tags: a.tags,
    nextActionAt: a.nextActionAt,
    lastContactAt: a.lastContactAt,
    external_id: a.externalId,
    updated_at: iso(a.updatedAt),
  };
}
function supRow(s: typeof suppliers.$inferSelect) {
  return {
    wtc_id: s.id,
    name: s.name,
    category: (s.category ? CATEGORY_ZH[s.category] : undefined) ?? s.category,
    contactName: s.contactName,
    contactPhone: s.contactPhone,
    contactWechat: s.contactWechat,
    stage: stageToZh("supplier", s.stage),
    amountCny: s.amountCny != null ? Number(s.amountCny) : null,
    startDate: s.startDate,
    endDate: s.endDate,
    accountTerms: s.accountTerms,
    risk: s.risk ? (RISK_ZH[s.risk] ?? s.risk) : null,
    memo: s.memo,
    external_id: s.externalId,
    updated_at: iso(s.updatedAt),
  };
}
function invRow(i: typeof investors.$inferSelect) {
  return {
    wtc_id: i.id,
    name: i.name,
    firm: i.firm,
    contactName: i.contactName,
    tags: i.tags,
    stage: stageToZh("investor", i.stage),
    memo: i.memo,
    external_id: i.externalId,
    updated_at: iso(i.updatedAt),
  };
}

export interface FieldSpec<T> {
  key: string;
  col: keyof T;
  parse?: (val: unknown, row: Record<string, unknown>) => unknown;
}

/**
 * 局部更新安全构造器：仅当 payload 明确包含该字段且非 undefined 时写入，
 * 避免 Google Sheets 只传部分列时把数据库已有字段覆写为 null。
 */
export function buildPartialRow<T extends Record<string, unknown>>(
  raw: Record<string, unknown>,
  specs: FieldSpec<T>[],
): Partial<T> {
  const out: Partial<T> = {};
  for (const s of specs) {
    if (!(s.key in raw) || raw[s.key] === undefined) continue;
    const val = s.parse ? s.parse(raw[s.key], raw) : raw[s.key];
    out[s.col] = val as T[keyof T];
  }
  return out;
}

const strOrNull = (v: unknown): string | null => {
  const s = v == null ? "" : String(v).trim();
  return s || null;
};

/* ---------------- 端点 ---------------- */
export async function handleFetch(c: Context) {
  if (!authed(c)) return deny(c);
  const sinceRaw = c.req.query("since");
  const since = sinceRaw && !Number.isNaN(Date.parse(sinceRaw)) ? new Date(sinceRaw) : new Date("2000-01-01");
  const db = getDb();
  const [acct, supp, inv] = await Promise.all([
    db.select().from(accounts).where(gte(accounts.updatedAt, since)).orderBy(asc(accounts.id)),
    db.select().from(suppliers).where(gte(suppliers.updatedAt, since)).orderBy(asc(suppliers.id)),
    db.select().from(investors).where(gte(investors.updatedAt, since)).orderBy(asc(investors.id)),
  ]);
  return c.json({ ok: true, tables: { accounts: acct.map(accRow), suppliers: supp.map(supRow), investors: inv.map(invRow) } });
}

export async function handleCommit(c: Context) {
  if (!authed(c)) return deny(c);
  const body = (await c.req.json().catch(() => null)) as
    | { upserts?: { accounts?: unknown[]; suppliers?: unknown[]; investors?: unknown[] } }
    | null;
  if (!body || !body.upserts) return c.json({ ok: false, error: "缺少 upserts" }, 400);

  const db = getDb();
  const out: Record<string, { inserted: number[]; updated: number[] }> = {
    accounts: { inserted: [], updated: [] },
    suppliers: { inserted: [], updated: [] },
    investors: { inserted: [], updated: [] },
  };

  type Acc = typeof accounts.$inferInsert;
  const accSpecs: FieldSpec<Acc>[] = [
    { key: "name", col: "name", parse: (v) => String(v ?? "").trim() },
    {
      key: "type",
      col: "relationshipType",
      parse: (v) => (TYPE_KEY[String(v ?? "")] ?? (String(v ?? "") || "client")) as Acc["relationshipType"],
    },
    { key: "kind", col: "kind", parse: (v) => (KIND_KEY[String(v ?? "")] ?? String(v ?? "")) as Acc["kind"] },
    { key: "industry", col: "industry", parse: strOrNull },
    {
      key: "stage",
      col: "stage",
      parse: (v, r) => {
        const typeKey = TYPE_KEY[String(r.type ?? "")] ?? (String(r.type ?? "") || "client");
        return stageFromZh(typeKey, v as string | null) as Acc["stage"];
      },
    },
    { key: "website", col: "website", parse: strOrNull },
    { key: "location", col: "location", parse: strOrNull },
    { key: "source", col: "source", parse: strOrNull },
    { key: "tags", col: "tags", parse: strOrNull },
    { key: "nextActionAt", col: "nextActionAt", parse: strOrNull },
    { key: "lastContactAt", col: "lastContactAt", parse: strOrNull },
    { key: "external_id", col: "externalId", parse: strOrNull },
  ];
  for (const raw of body.upserts.accounts ?? []) {
    const r = raw as Record<string, unknown>;
    const row = buildPartialRow<Acc>(r, accSpecs);
    const id = Number(r.wtc_id);
    if (id > 0 && !Number.isNaN(id)) {
      if (Object.keys(row).length > 0) {
        await db.update(accounts).set(row).where(eq(accounts.id, id));
      }
      out.accounts.updated.push(id);
    } else if (typeof row.name === "string" && row.name) {
      const [res] = await db.insert(accounts).values({
        relationshipType: "client",
        kind: "company",
        stage: "prospect",
        ...row,
        name: row.name,
      });
      out.accounts.inserted.push(Number(res.insertId));
    }
  }

  type Sup = typeof suppliers.$inferInsert;
  const supSpecs: FieldSpec<Sup>[] = [
    { key: "name", col: "name", parse: (v) => String(v ?? "").trim() },
    {
      key: "category",
      col: "category",
      parse: (v) => {
        const cat = String(v ?? "").trim();
        return ((CATEGORY_KEY[cat] ?? cat) || null) as Sup["category"];
      },
    },
    { key: "contactName", col: "contactName", parse: strOrNull },
    { key: "contactPhone", col: "contactPhone", parse: strOrNull },
    { key: "contactWechat", col: "contactWechat", parse: strOrNull },
    { key: "stage", col: "stage", parse: (v) => stageFromZh("supplier", v as string | null) as Sup["stage"] },
    {
      key: "amountCny",
      col: "amountCny",
      parse: (v) => (v != null && String(v).trim() !== "" ? String(v).trim() : null),
    },
    { key: "startDate", col: "startDate", parse: strOrNull },
    { key: "endDate", col: "endDate", parse: strOrNull },
    { key: "accountTerms", col: "accountTerms", parse: strOrNull },
    {
      key: "risk",
      col: "risk",
      parse: (v) => {
        const rk = String(v ?? "").trim();
        return ((RISK_KEY[rk] ?? rk) || null) as Sup["risk"];
      },
    },
    { key: "memo", col: "memo", parse: strOrNull },
    { key: "external_id", col: "externalId", parse: strOrNull },
  ];
  for (const raw of body.upserts.suppliers ?? []) {
    const r = raw as Record<string, unknown>;
    const row = buildPartialRow<Sup>(r, supSpecs);
    const id = Number(r.wtc_id);
    if (id > 0 && !Number.isNaN(id)) {
      if (Object.keys(row).length > 0) {
        await db.update(suppliers).set(row).where(eq(suppliers.id, id));
      }
      out.suppliers.updated.push(id);
    } else if (typeof row.name === "string" && row.name) {
      const [res] = await db.insert(suppliers).values({
        stage: "contacting",
        ...row,
        name: row.name,
      });
      out.suppliers.inserted.push(Number(res.insertId));
    }
  }

  type Inv = typeof investors.$inferInsert;
  const invSpecs: FieldSpec<Inv>[] = [
    { key: "name", col: "name", parse: (v) => String(v ?? "").trim() },
    { key: "firm", col: "firm", parse: strOrNull },
    { key: "contactName", col: "contactName", parse: strOrNull },
    { key: "tags", col: "tags", parse: strOrNull },
    { key: "stage", col: "stage", parse: (v) => stageFromZh("investor", v as string | null) as Inv["stage"] },
    { key: "memo", col: "memo", parse: strOrNull },
    { key: "external_id", col: "externalId", parse: strOrNull },
  ];
  for (const raw of body.upserts.investors ?? []) {
    const r = raw as Record<string, unknown>;
    const row = buildPartialRow<Inv>(r, invSpecs);
    const id = Number(r.wtc_id);
    if (id > 0 && !Number.isNaN(id)) {
      if (Object.keys(row).length > 0) {
        await db.update(investors).set(row).where(eq(investors.id, id));
      }
      out.investors.updated.push(id);
    } else if (typeof row.name === "string" && row.name) {
      const [res] = await db.insert(investors).values({
        stage: "to_contact",
        ...row,
        name: row.name,
      });
      out.investors.inserted.push(Number(res.insertId));
    }
  }
  return c.json({ ok: true, result: out });
}

/** 注册到 Hono app（必须放在 /api/* 404 之前） */
export function registerSyncApi(app: Hono<{ Bindings: HttpBindings }>) {
  app.get("/api/sync/fetch", handleFetch);
  app.post("/api/sync/commit", handleCommit);
}
