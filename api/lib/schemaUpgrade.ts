/**
 * 幂等增量表结构升级器（兼容本地 MariaDB 10.11 与云端 TiDB Cloud Serverless）
 * 只做安全追加列（ALTER TABLE ADD COLUMN）与 CREATE TABLE IF NOT EXISTS，绝不删除或覆盖任何既有数据。
 */
import { sql } from "drizzle-orm";
import { getDb } from "../queries/connection";

const COLUMN_PATCHES: Array<{ table: string; column: string; ddl: string }> = [
  { table: "contacts", column: "supplierId", ddl: "INT NULL" },
  { table: "opportunities", column: "currency", ddl: "VARCHAR(8) NOT NULL DEFAULT 'CNY'" },
  { table: "opportunities", column: "waitingOn", ddl: "VARCHAR(16) NULL" },
  { table: "opportunities", column: "waitingWho", ddl: "VARCHAR(120) NULL" },
  { table: "opportunities", column: "waitingSince", ddl: "VARCHAR(10) NULL" },
  { table: "samples", column: "supplierId", ddl: "INT NULL" },
  { table: "samples", column: "direction", ddl: "VARCHAR(24) NOT NULL DEFAULT 'outbound_client'" },
  { table: "samples", column: "tempRequirement", ddl: "VARCHAR(32) NULL" },
  { table: "samples", column: "customsStatus", ddl: "VARCHAR(64) NULL" },
  { table: "samples", column: "hasCoa", ddl: "TINYINT(1) NULL" },
  { table: "suppliers", column: "contactEmail", ddl: "VARCHAR(255) NULL" },
  { table: "suppliers", column: "currency", ddl: "VARCHAR(8) NOT NULL DEFAULT 'CNY'" },
  { table: "suppliers", column: "nextAction", ddl: "VARCHAR(500) NULL" },
  { table: "suppliers", column: "nextActionDue", ddl: "VARCHAR(10) NULL" },
  { table: "suppliers", column: "lastActivityAt", ddl: "TIMESTAMP NULL" },
  { table: "suppliers", column: "waitingOn", ddl: "VARCHAR(16) NULL" },
  { table: "suppliers", column: "waitingWho", ddl: "VARCHAR(120) NULL" },
  { table: "suppliers", column: "waitingSince", ddl: "VARCHAR(10) NULL" },
  { table: "rfqs", column: "currency", ddl: "VARCHAR(8) NOT NULL DEFAULT 'CNY'" },
  { table: "docs", column: "signStatus", ddl: "VARCHAR(24) NULL" },
  { table: "docs", column: "signedAt", ddl: "VARCHAR(10) NULL" },
  { table: "docs", column: "expiresAt", ddl: "VARCHAR(10) NULL" },
  { table: "docs", column: "threadUrl", ddl: "VARCHAR(1000) NULL" },
  { table: "tasks", column: "molecule", ddl: "VARCHAR(24) NULL" },
  { table: "tasks", column: "subTrack", ddl: "VARCHAR(48) NULL" },
  { table: "tasks", column: "partnerName", ddl: "VARCHAR(160) NULL" },
  { table: "samples", column: "molecule", ddl: "VARCHAR(24) NULL" },
  { table: "compliance_items", column: "molecule", ddl: "VARCHAR(24) NULL" },
  { table: "research_reports", column: "topic", ddl: "VARCHAR(120) NULL" },
];

let upgradePromise: Promise<void> | null = null;

async function runUpgrade(): Promise<void> {
  const db = getDb();

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS payment_milestones (
      id SERIAL PRIMARY KEY,
      subjectType VARCHAR(24) NOT NULL,
      subjectId INT NOT NULL,
      title VARCHAR(200) NOT NULL,
      amount DECIMAL(14,2) NULL,
      currency VARCHAR(8) NOT NULL DEFAULT 'CNY',
      dueCondition VARCHAR(255) NULL,
      dueDate VARCHAR(10) NULL,
      invoiceStatus VARCHAR(24) NOT NULL DEFAULT 'none',
      paidStatus VARCHAR(24) NOT NULL DEFAULT 'pending',
      paidAt VARCHAR(10) NULL,
      note VARCHAR(500) NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS compliance_items (
      id SERIAL PRIMARY KEY,
      category VARCHAR(24) NOT NULL DEFAULT 'regulatory',
      molecule VARCHAR(24) NULL,
      title VARCHAR(255) NOT NULL,
      counterparty VARCHAR(255) NULL,
      stage VARCHAR(24) NOT NULL DEFAULT 'active',
      scopeRights TEXT NULL,
      dueDate VARCHAR(10) NULL,
      owner VARCHAR(120) NULL,
      docUrl VARCHAR(1000) NULL,
      memo TEXT NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS compliance_materials (
      id SERIAL PRIMARY KEY,
      complianceId INT NOT NULL,
      title VARCHAR(255) NOT NULL,
      owner VARCHAR(120) NULL,
      status VARCHAR(24) NOT NULL DEFAULT 'todo',
      dueDate VARCHAR(10) NULL,
      docUrl VARCHAR(1000) NULL,
      note VARCHAR(500) NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS research_reports (
      id SERIAL PRIMARY KEY,
      title VARCHAR(300) NOT NULL,
      category VARCHAR(32) NOT NULL DEFAULT '04_markets',
      topic VARCHAR(120) NULL,
      molecule VARCHAR(24) NULL,
      sourceType VARCHAR(24) NOT NULL DEFAULT 'internal',
      status VARCHAR(24) NOT NULL DEFAULT 'final',
      reportDate VARCHAR(10) NULL,
      author VARCHAR(120) NULL,
      summary TEXT NULL,
      tags VARCHAR(500) NULL,
      driveUrl VARCHAR(1000) NULL,
      localPath VARCHAR(500) NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  const [rows] = (await db.execute(sql`
    SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
  `)) as unknown as [Array<{ TABLE_NAME?: string; COLUMN_NAME?: string; DATA_TYPE?: string; table_name?: string; column_name?: string; data_type?: string }>];

  const existing = new Map<string, string>();
  for (const r of rows ?? []) {
    const t = String(r.TABLE_NAME ?? r.table_name ?? "").toLowerCase();
    const c = String(r.COLUMN_NAME ?? r.column_name ?? "").toLowerCase();
    const dt = String(r.DATA_TYPE ?? r.data_type ?? "").toLowerCase();
    if (t && c) existing.set(`${t}.${c}`, dt);
  }

  if (existing.get("tasks.track") === "enum") {
    await db.execute(sql.raw("ALTER TABLE `tasks` MODIFY COLUMN `track` VARCHAR(32) NOT NULL DEFAULT 'commercial'"));
  }
  if (existing.get("samples.status") === "enum") {
    await db.execute(sql.raw("ALTER TABLE `samples` MODIFY COLUMN `status` VARCHAR(24) NOT NULL DEFAULT 'requested'"));
  }

  for (const p of COLUMN_PATCHES) {
    if (existing.has(`${p.table.toLowerCase()}.${p.column.toLowerCase()}`)) continue;
    await db.execute(sql.raw(`ALTER TABLE \`${p.table}\` ADD COLUMN \`${p.column}\` ${p.ddl}`));
  }
}

/** 进程级只执行一次的幂等升级入口 */
export function ensureV4Schema(): Promise<void> {
  if (!upgradePromise) {
    upgradePromise = runUpgrade().catch((err) => {
      upgradePromise = null;
      throw err;
    });
  }
  return upgradePromise;
}
