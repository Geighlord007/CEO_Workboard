/**
 * CRM 模块共享小工具
 * 统一处理沟通时间线与跟进记录（followups）双写及关联实体最近联系日同步。
 */
import { eq } from "drizzle-orm";
import {
  accounts,
  opportunities,
  activities,
  followups,
  suppliers,
  investors,
  contacts,
  tasks,
  type FollowupEntityType,
} from "@db/schema";
import { addDays, dayFmt, mondayOf } from "./helpers";
import type { getDb } from "./queries/connection";

export type Db = ReturnType<typeof getDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbLike = Db | Tx;

export interface CrmActivityInput {
  subjectType: "opportunity" | "account";
  subjectId: number;
  kind: string;
  summary: string;
  nextActionAt: string | null;
  happenedAt?: Date;
}

export interface UnifiedFollowupInput {
  entityType: FollowupEntityType;
  entityId: number;
  title: string;
  followDate: string;
  note?: string | null;
  nextActionAt?: string | null;
  createTask?: boolean;
  taskTitle?: string | null;
}

/** 计算沟通记录对应的真实联系日期（绝不使用 nextActionAt 覆盖） */
export function resolveContactDay(happenedAt?: Date): string {
  return dayFmt(happenedAt ?? new Date());
}

/**
 * 插入一条 CRM 沟通记录，同步刷新关联主体最近联系日，并镜像写入 followups 表。
 */
export async function insertCrmActivity(tx: DbLike, input: CrmActivityInput): Promise<void> {
  const happenedAt = input.happenedAt ?? new Date();
  const contactDay = resolveContactDay(happenedAt);
  await tx.insert(activities).values({
    subjectType: input.subjectType,
    subjectId: input.subjectId,
    kind: input.kind,
    summary: input.summary,
    nextActionAt: input.nextActionAt,
    happenedAt,
  });

  if (input.subjectType === "opportunity") {
    const [opp] = await tx
      .select({ accountId: opportunities.accountId, title: opportunities.title })
      .from(opportunities)
      .where(eq(opportunities.id, input.subjectId))
      .limit(1);
    await tx
      .update(opportunities)
      .set({ lastActivityAt: happenedAt, nextActionDue: input.nextActionAt ?? null })
      .where(eq(opportunities.id, input.subjectId));
    if (opp?.accountId) {
      await tx.insert(followups).values({
        entityType: "account",
        entityId: opp.accountId,
        title: `[商机] ${input.summary.slice(0, 180)}`,
        followDate: contactDay,
        note: opp.title ? `商机：${opp.title}` : null,
      });
      await tx
        .update(accounts)
        .set({ lastContactAt: contactDay })
        .where(eq(accounts.id, opp.accountId));
    }
    return;
  }

  await tx
    .update(accounts)
    .set({ lastContactAt: contactDay, nextActionAt: input.nextActionAt })
    .where(eq(accounts.id, input.subjectId));
  await tx.insert(followups).values({
    entityType: "account",
    entityId: input.subjectId,
    title: input.summary.slice(0, 200),
    followDate: contactDay,
    note: input.nextActionAt ? `下次跟进：${input.nextActionAt}` : null,
  });
}

/** 同步父实体的最近联系日与下次动作（在 followups.create 与 followup.log 共用） */
export async function syncParentAfterFollowup(
  tx: DbLike,
  input: Pick<UnifiedFollowupInput, "entityType" | "entityId" | "followDate" | "nextActionAt" | "title">,
): Promise<void> {
  if (input.entityType === "account") {
    const patch: Partial<typeof accounts.$inferInsert> = { lastContactAt: input.followDate };
    if (input.nextActionAt !== undefined) patch.nextActionAt = input.nextActionAt;
    await tx.update(accounts).set(patch).where(eq(accounts.id, input.entityId));
  } else if (input.entityType === "investor") {
    const patch: Partial<typeof investors.$inferInsert> = { lastContactAt: input.followDate };
    if (input.nextActionAt !== undefined) patch.nextAction = input.nextActionAt ?? input.title;
    await tx.update(investors).set(patch).where(eq(investors.id, input.entityId));
  } else if (input.entityType === "contact") {
    await tx.update(contacts).set({ lastContactAt: input.followDate }).where(eq(contacts.id, input.entityId));
  } else if (input.entityType === "supplier") {
    await tx.update(suppliers).set({ updatedAt: new Date() }).where(eq(suppliers.id, input.entityId));
  }
}

/** 统一跟进写入：插入 followups + 同步父实体最近联系日 + 可选联动生成本周/下周任务 */
export async function recordUnifiedFollowup(tx: DbLike, input: UnifiedFollowupInput): Promise<{ followupId: number }> {
  const [res] = await tx.insert(followups).values({
    entityType: input.entityType,
    entityId: input.entityId,
    title: input.title.slice(0, 200),
    followDate: input.followDate,
    note: input.note ?? null,
  });
  await syncParentAfterFollowup(tx, input);

  if (input.createTask) {
    const due = input.nextActionAt ?? addDays(new Date(), 3).toISOString().slice(0, 10);
    const mon = mondayOf(new Date(due + "T00:00:00"));
    const track =
      input.entityType === "supplier" ? "supplier" : input.entityType === "investor" ? "ceo" : "bd";
    await tx.insert(tasks).values({
      title: (input.taskTitle || `跟进：${input.title}`).slice(0, 500),
      track,
      priority: 1,
      dueDate: due,
      weekOf: dayFmt(mon),
      subjectType: input.entityType,
      subjectId: input.entityId,
    });
  }
  return { followupId: Number(res.insertId) };
}
