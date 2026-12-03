import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describeStepChanges, MANUAL_CONFIRM_KINDS } from "../../contracts/stepDiff";
import type { Step } from "../../contracts/commands";
import { createMemoryProposalStore, runApprovedProposal, saveProposal, setProposalStoreForTests } from "../proposalStore";
import { computePipelineAmounts, isOverdueTask, isPendingSample, isStaleOpportunity, isStaleSupplier } from "../metrics";

const sampleSteps: Step[] = [
  {
    kind: "opp.stage",
    id: 20,
    title: "酶催化项目",
    stage: "sample_poc",
    lostReason: null,
    label: "商机「酶催化项目」阶段：识别 → 样品/POC",
    before: { stage: "identify" },
  },
  {
    kind: "followup.log",
    label: "记录客户跟进：北科生物 · 电话沟通",
    followup: {
      entityType: "account",
      entityId: 10,
      title: "电话沟通",
      followDate: "2026-12-01",
      note: null,
      nextActionAt: "2026-12-05",
      createTask: false,
    },
  },
];

describe("stepDiff 与高风险标记", () => {
  it("提取字段前后值并正确标记改阶段与删除为手动确认项", () => {
    const diffs = describeStepChanges(sampleSteps[0]);
    expect(diffs).toEqual([{ field: "商机阶段", before: "identify", after: "sample_poc" }]);
    expect(MANUAL_CONFIRM_KINDS.has("opp.stage")).toBe(true);
    expect(MANUAL_CONFIRM_KINDS.has("task.remove")).toBe(true);
    expect(MANUAL_CONFIRM_KINDS.has("followup.log")).toBe(false);
  });
});

describe("proposalStore 幂等执行与有效期校验", () => {
  let mem: ReturnType<typeof createMemoryProposalStore>;

  beforeEach(() => {
    mem = createMemoryProposalStore();
    setProposalStoreForTests(mem);
  });
  afterEach(() => setProposalStoreForTests(undefined));

  it("带编号执行一次后记录批准人，重复提交被拦截", async () => {
    const { planId } = await saveProposal(sampleSteps, "admin@example.com");
    const exec = vi.fn().mockResolvedValue({ ok: true as const, executed: 1 });

    const first = await runApprovedProposal({ planId, selectedIndices: [1], approvedBy: "admin@example.com", executor: exec });
    expect(first.ok).toBe(true);
    expect(exec).toHaveBeenCalledTimes(1);
    expect(exec.mock.calls[0][0]).toEqual([sampleSteps[1]]);
    expect(mem.records.get(planId)?.approvedBy).toBe("admin@example.com");

    const second = await runApprovedProposal({ planId, selectedIndices: [1], approvedBy: "admin@example.com", executor: exec });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.message).toContain("已阻止重复写入");
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it("过期提案与不存在编号均被拒绝，执行失败时释放占用", async () => {
    const { planId: expiredId } = await saveProposal(sampleSteps, "admin@example.com", -1000);
    const exec = vi.fn().mockResolvedValue({ ok: true as const, executed: 1 });
    const expRes = await runApprovedProposal({ planId: expiredId, selectedIndices: [0], approvedBy: "admin", executor: exec });
    expect(expRes.ok).toBe(false);
    if (!expRes.ok) expect(expRes.message).toContain("有效期");

    const missingRes = await runApprovedProposal({ planId: "missing-plan-id", selectedIndices: [0], approvedBy: "admin", executor: exec });
    expect(missingRes.ok).toBe(false);

    const { planId: retryId } = await saveProposal(sampleSteps, "admin@example.com");
    const failOnce = vi.fn().mockResolvedValueOnce({ ok: false as const, at: 0, message: "并发失败" }).mockResolvedValueOnce({ ok: true as const, executed: 1 });
    const r1 = await runApprovedProposal({ planId: retryId, selectedIndices: [0], approvedBy: "admin", executor: failOnce });
    expect(r1.ok).toBe(false);
    const r2 = await runApprovedProposal({ planId: retryId, selectedIndices: [0], approvedBy: "admin", executor: failOnce });
    expect(r2.ok).toBe(true);
  });
});

describe("第 2 层统一指标口径", () => {
  it("跨周逾期、停滞商机/供应商、待回访样品与多币种折算计算一致", () => {
    expect(isOverdueTask({ done: false, dueDate: "2026-11-30" }, "2026-12-01")).toBe(true);
    expect(isOverdueTask({ done: true, dueDate: "2026-11-30" }, "2026-12-01")).toBe(false);
    expect(isStaleOpportunity({ stage: "proposal_quote", nextActionDue: "2026-11-28", lastActivityAt: null, updatedAt: new Date("2026-12-01T00:00:00Z") }, "2026-12-01", new Date("2026-11-17T00:00:00Z"))).toBe(true);
    expect(isStaleSupplier({ stage: "quoting", waitingOn: "me", waitingSince: "2026-11-27", updatedAt: new Date("2026-12-01T00:00:00Z") }, "2026-12-01", new Date("2026-11-17T00:00:00Z"), "2026-11-28")).toBe(true);
    expect(isStaleSupplier({ stage: "completed", waitingOn: "me", waitingSince: "2026-11-01", updatedAt: new Date("2026-11-01T00:00:00Z") }, "2026-12-01", new Date("2026-11-17T00:00:00Z"), "2026-11-28")).toBe(false);
    expect(isPendingSample({ status: "sent", followUpAt: null, sentAt: "2026-11-20" }, "2026-12-01", "2026-11-24")).toBe(true);
    expect(
      computePipelineAmounts([
        { stage: "sample_poc", amountCny: "100000", currency: "CNY" },
        { stage: "contract", amountCny: 10000, currency: "USD" },
      ]),
    ).toEqual({
      totalAmount: 172000,
      weightedAmount: 117600,
      byCurrency: { CNY: 100000, USD: 10000 },
    });
  });
});
