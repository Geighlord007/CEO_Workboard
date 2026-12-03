/**
 * 第 2 层：统一业务指标口径（看板、CEO 周报、网站 AI 助手与 workboard-mcp 共用）
 * 任何指标只在此处定义一次，避免不同入口算出不同数字。
 */
export const STAGE_PROB: Record<string, number> = {
  identify: 10,
  tech_discussion: 20,
  proposal_quote: 40,
  sample_poc: 60,
  contract: 80,
  delivery: 90,
  won: 100,
  lost: 0,
};

/** 看板折算参考汇率（用于跨币种总额估算，同时保留各币种原值分组） */
export const FX_TO_CNY: Record<string, number> = {
  CNY: 1,
  USD: 7.2,
  EUR: 7.8,
};

export function toCnyEquivalent(amount: string | number | null | undefined, currency?: string | null): number {
  const n = Number(amount ?? 0);
  if (!Number.isFinite(n)) return 0;
  const fx = FX_TO_CNY[(currency ?? "CNY").toUpperCase()] ?? 1;
  return n * fx;
}

export const INACTIVE_ACCOUNT_STAGES = new Set(["inactive", "lost", "ended", "dropped", "failed"]);
export const INACTIVE_INVESTOR_STAGES = new Set(["to_contact", "funded", "declined", "withdrawn"]);
export const CLOSED_OPP_STAGES = new Set(["won", "lost"]);
export const CLOSED_SUPPLIER_STAGES = new Set(["completed", "terminated"]);
export const CLOSED_SAMPLE_STATUS = new Set(["passed", "failed", "delivered"]);

/** 未完成且到期日早于今天（北京时间）即逾期（跨周统计，不遗漏上周未结转逾期项） */
export function isOverdueTask(t: { done: boolean; dueDate: string | null }, today: string): boolean {
  return !t.done && Boolean(t.dueDate && t.dueDate < today);
}

/** 开放商机：下一步到期早于今天、卡在我方超3天，或最近活动/更新时间早于 14 天前 */
export function isStaleOpportunity(
  o: {
    stage: string;
    nextActionDue: string | null;
    waitingOn?: string | null;
    waitingSince?: string | null;
    lastActivityAt: Date | string | null;
    updatedAt: Date | string;
  },
  today: string,
  staleCutoff: Date,
  waitingMeCutoff?: string,
): boolean {
  if (CLOSED_OPP_STAGES.has(o.stage)) return false;
  if (o.nextActionDue != null && o.nextActionDue < today) return true;
  if (o.waitingOn === "me" && waitingMeCutoff && (!o.waitingSince || o.waitingSince <= waitingMeCutoff)) return true;
  const act = o.lastActivityAt ? new Date(o.lastActivityAt) : new Date(o.updatedAt);
  return act < staleCutoff;
}

/** 活跃供应商：下一步到期早于今天、卡在我方超3天，或推进中（询价/NDA/合同/执行）超 14 天无更新 */
export function isStaleSupplier(
  s: {
    stage: string;
    nextActionDue?: string | null;
    waitingOn?: string | null;
    waitingSince?: string | null;
    lastActivityAt?: Date | string | null;
    updatedAt: Date | string;
  },
  today: string,
  staleCutoff: Date,
  waitingMeCutoff: string,
): boolean {
  if (CLOSED_SUPPLIER_STAGES.has(s.stage) || s.stage === "prospecting") return false;
  if (s.nextActionDue && s.nextActionDue < today) return true;
  if (s.waitingOn === "me" && (!s.waitingSince || s.waitingSince <= waitingMeCutoff)) return true;
  const act = s.lastActivityAt ? new Date(s.lastActivityAt) : new Date(s.updatedAt);
  return act < staleCutoff;
}

/** 未完结样品：回访日早于今天，或寄出超过 7 天 */
export function isPendingSample(
  s: { status: string; followUpAt: string | null; sentAt: string | null },
  today: string,
  sampleWarnDay: string,
): boolean {
  if (CLOSED_SAMPLE_STATUS.has(s.status)) return false;
  if (s.followUpAt && s.followUpAt < today) return true;
  return s.sentAt != null && s.sentAt <= sampleWarnDay;
}

/** 商业管道折算人民币总额、加权金额与分币种原值汇总 */
export function computePipelineAmounts(
  openOpps: ReadonlyArray<{
    stage: string;
    amountCny: string | number | null;
    currency?: string | null;
    probability?: number | null;
  }>,
): { totalAmount: number; weightedAmount: number; byCurrency: Record<string, number> } {
  let totalAmount = 0;
  let weighted = 0;
  const byCurrency: Record<string, number> = {};
  for (const o of openOpps) {
    const raw = Number(o.amountCny ?? 0);
    const cur = (o.currency ?? "CNY").toUpperCase();
    if (raw > 0) byCurrency[cur] = (byCurrency[cur] ?? 0) + raw;
    const cny = toCnyEquivalent(raw, cur);
    const prob = o.probability ?? STAGE_PROB[o.stage] ?? 0;
    totalAmount += cny;
    weighted += (cny * prob) / 100;
  }
  return { totalAmount: Math.round(totalAmount), weightedAmount: Math.round(weighted), byCurrency };
}
