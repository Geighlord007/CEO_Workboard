/**
 * 服务端 AI 提案持久化与一次性幂等核验（带编号、有效期、批准人留痕）
 * 使用懒建表 ai_proposals，兼容本地 MariaDB 与线上 TiDB Cloud；单测可切换内存存储。
 */
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { stepSchema, type Step } from "@contracts/commands";
import { getDb } from "./queries/connection";
import { z } from "zod";

const DEFAULT_TTL_MS = 30 * 60 * 1000;
const stepsArray = z.array(stepSchema);

export interface StoredProposal {
  id: string;
  steps: Step[];
  createdBy: string | null;
  createdAt: Date;
  expiresAt: Date;
  executedAt: Date | null;
  approvedBy: string | null;
}

export interface ProposalStoreAdapter {
  save(rec: StoredProposal): Promise<void>;
  find(id: string): Promise<StoredProposal | null>;
  claimExecution(id: string, approvedBy: string, now: Date): Promise<"ok" | "not_found" | "expired" | "already_executed">;
  releaseClaim(id: string): Promise<void>;
}

let tableReady = false;

async function ensureProposalTable() {
  if (tableReady) return;
  const db = getDb();
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ai_proposals (
      id VARCHAR(64) PRIMARY KEY,
      steps_json MEDIUMTEXT NOT NULL,
      created_by VARCHAR(255) NULL,
      created_at DATETIME NOT NULL,
      expires_at DATETIME NOT NULL,
      executed_at DATETIME NULL,
      approved_by VARCHAR(255) NULL
    )
  `);
  tableReady = true;
}

const dbAdapter: ProposalStoreAdapter = {
  async save(rec) {
    await ensureProposalTable();
    const db = getDb();
    await db.execute(sql`
      INSERT INTO ai_proposals (id, steps_json, created_by, created_at, expires_at)
      VALUES (${rec.id}, ${JSON.stringify(rec.steps)}, ${rec.createdBy}, ${rec.createdAt}, ${rec.expiresAt})
    `);
  },
  async find(id) {
    await ensureProposalTable();
    const db = getDb();
    const [rows] = (await db.execute(sql`
      SELECT id, steps_json, created_by, created_at, expires_at, executed_at, approved_by
      FROM ai_proposals WHERE id = ${id} LIMIT 1
    `)) as unknown as [Array<Record<string, unknown>>];
    const r = rows?.[0];
    if (!r) return null;
    const parsed = stepsArray.safeParse(JSON.parse(String(r.steps_json ?? "[]")));
    if (!parsed.success) return null;
    return {
      id: String(r.id),
      steps: parsed.data,
      createdBy: r.created_by ? String(r.created_by) : null,
      createdAt: new Date(String(r.created_at)),
      expiresAt: new Date(String(r.expires_at)),
      executedAt: r.executed_at ? new Date(String(r.executed_at)) : null,
      approvedBy: r.approved_by ? String(r.approved_by) : null,
    };
  },
  async claimExecution(id, approvedBy, now) {
    await ensureProposalTable();
    const db = getDb();
    const [res] = (await db.execute(sql`
      UPDATE ai_proposals
      SET executed_at = ${now}, approved_by = ${approvedBy}
      WHERE id = ${id} AND executed_at IS NULL AND expires_at > ${now}
    `)) as unknown as [{ affectedRows?: number }];
    if (res?.affectedRows === 1) return "ok";
    const row = await dbAdapter.find(id);
    if (!row) return "not_found";
    if (row.executedAt) return "already_executed";
    return "expired";
  },
  async releaseClaim(id) {
    await ensureProposalTable();
    const db = getDb();
    await db.execute(sql`UPDATE ai_proposals SET executed_at = NULL, approved_by = NULL WHERE id = ${id}`);
  },
};

let activeStore: ProposalStoreAdapter = dbAdapter;

export function setProposalStoreForTests(store?: ProposalStoreAdapter) {
  activeStore = store ?? dbAdapter;
}

export function createMemoryProposalStore(): ProposalStoreAdapter & { records: Map<string, StoredProposal> } {
  const records = new Map<string, StoredProposal>();
  return {
    records,
    async save(rec) {
      records.set(rec.id, { ...rec });
    },
    async find(id) {
      const r = records.get(id);
      return r ? { ...r } : null;
    },
    async claimExecution(id, approvedBy, now) {
      const r = records.get(id);
      if (!r) return "not_found";
      if (r.executedAt) return "already_executed";
      if (r.expiresAt.getTime() <= now.getTime()) return "expired";
      r.executedAt = now;
      r.approvedBy = approvedBy;
      return "ok";
    },
    async releaseClaim(id) {
      const r = records.get(id);
      if (r) {
        r.executedAt = null;
        r.approvedBy = null;
      }
    },
  };
}

export async function saveProposal(
  steps: Step[],
  createdBy?: string | null,
  ttlMs = DEFAULT_TTL_MS,
): Promise<{ planId: string; expiresAt: string }> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);
  const planId = randomUUID();
  await activeStore.save({
    id: planId,
    steps,
    createdBy: createdBy ?? null,
    createdAt: now,
    expiresAt,
    executedAt: null,
    approvedBy: null,
  });
  return { planId, expiresAt: expiresAt.toISOString() };
}

export async function runApprovedProposal(params: {
  planId: string;
  selectedIndices?: number[];
  approvedBy: string;
  executor: (steps: Step[]) => Promise<{ ok: true; executed: number } | { ok: false; at: number; message: string }>;
}): Promise<{ ok: true; executed: number; planId: string; approvedBy: string } | { ok: false; at: number; message: string }> {
  const rec = await activeStore.find(params.planId);
  if (!rec) return { ok: false, at: 0, message: "提案编号不存在或已被清理，请重新生成提案。" };
  const chosen =
    params.selectedIndices && params.selectedIndices.length > 0
      ? [...new Set(params.selectedIndices)].filter((i) => i >= 0 && i < rec.steps.length).map((i) => rec.steps[i])
      : rec.steps;
  if (chosen.length === 0) return { ok: false, at: 0, message: "未勾选任何有效步骤，未执行写入。" };

  const claimed = await activeStore.claimExecution(params.planId, params.approvedBy, new Date());
  if (claimed === "already_executed") {
    return { ok: false, at: 0, message: "该提案已执行过，已阻止重复写入。" };
  }
  if (claimed === "expired") {
    return { ok: false, at: 0, message: "该提案已超过 30 分钟有效期，请重新生成提案后再确认。" };
  }
  if (claimed === "not_found") {
    return { ok: false, at: 0, message: "提案编号不存在，请重新生成提案。" };
  }

  try {
    const res = await params.executor(chosen);
    if (!res.ok) {
      await activeStore.releaseClaim(params.planId);
      return res;
    }
    return { ok: true, executed: res.executed, planId: params.planId, approvedBy: params.approvedBy };
  } catch (err) {
    await activeStore.releaseClaim(params.planId);
    throw err;
  }
}
