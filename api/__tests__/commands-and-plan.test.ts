import { describe, expect, it } from "vitest";
import { DESTRUCTIVE_KINDS } from "../../contracts/commands";
import { describeStepChanges } from "../../contracts/stepDiff";
import { planFromIntents, type PlanCtx } from "../plan";
import { resolveContactDay } from "../crm-helpers";

const baseCtx: PlanCtx = {
  today: "2026-11-27",
  allowedWeeks: ["2026-11-16", "2026-11-23", "2026-11-30"],
  tasks: [],
  risks: [],
  notes: [],
  activityToday: null,
  accounts: [{ id: 10, name: "北科生物" }],
  opportunities: [{ id: 20, title: "酶催化项目", accountId: 10, stage: "identify" }],
  suppliers: [{ id: 30, name: "EuroFungi CDMO", stage: "contacting" }],
  investors: [{ id: 40, name: "红杉生物基金", stage: "contacted" }],
  contacts: [{ id: 50, name: "张博士", outreachStage: "toContact" }],
  payments: [{ id: 60, title: "首付款 30%", invoiceStatus: "none", paidStatus: "pending", dueDate: "2026-12-05" }],
  compliances: [{ id: 70, title: "β-乳球蛋白 US GRAS 申报" }],
  complianceMaterials: [{ id: 80, complianceId: 70, title: "毒理学评估报告", status: "in_progress", dueDate: "2026-12-01" }],
};

describe("commands, planFromIntents, and crm-helpers", () => {
  it("expands followup.log, investor.stage, supplier.stage, contact.outreach", () => {
    const raw = JSON.stringify({
      intents: [
        {
          kind: "followup.log",
          entityType: "investor",
          entityId: 40,
          title: "完成二轮路演并发送技术白皮书",
          nextActionAt: "2026-12-03",
          createTask: true,
        },
        { kind: "investor.stage", id: 40, stage: "pitched", nextAction: "下周二确认DD清单" },
        { kind: "supplier.stage", id: 30, stage: "nda", ndaSigned: true },
        { kind: "contact.outreach", id: 50, outreachStage: "meeting" },
      ],
    });
    const res = planFromIntents(raw, baseCtx);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.steps).toHaveLength(4);
    expect(res.steps[0].kind).toBe("followup.log");
    expect(res.steps[1].kind).toBe("investor.stage");
    expect(res.steps[2].kind).toBe("supplier.stage");
    expect(res.steps[3].kind).toBe("contact.outreach");
  });

  it("blocks nonexistent entity IDs with ask response", () => {
    const raw = JSON.stringify({
      intents: [{ kind: "investor.stage", id: 99999, stage: "dd" }],
    });
    const res = planFromIntents(raw, baseCtx);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe("ask");
  });

  it("marks only remove operations as destructive", () => {
    expect(DESTRUCTIVE_KINDS.has("task.remove")).toBe(true);
    expect(DESTRUCTIVE_KINDS.has("followup.log")).toBe(false);
  });

  it("resolveContactDay uses happenedAt instead of future nextActionAt", () => {
    const d = new Date("2026-11-27T09:30:00");
    expect(resolveContactDay(d)).toBe("2026-11-27");
  });

  it("expands payment, compliance material, and doc intents with field diffs", () => {
    const raw = JSON.stringify({
      intents: [
        { kind: "payment.create", subjectType: "supplier", subjectId: 30, title: "二期里程碑款", amount: 15000, currency: "EUR", dueDate: "2026-12-15" },
        { kind: "payment.update", id: 60, invoiceStatus: "received", paidStatus: "settled" },
        { kind: "compliance.create", category: "regulatory", title: "新食品原料备案", counterparty: "外部法规顾问", dueDate: "2027-03-01" },
        { kind: "compliance.material.add", complianceId: 70, title: "3批次 COA 报告", owner: "质检", dueDate: "2026-12-10" },
        { kind: "compliance.material.status", id: 80, status: "done" },
        { kind: "doc.create", subjectType: "compliance", subjectId: 70, title: "专家组审评协议", docKind: "contract", signStatus: "waiting_us", expiresAt: "2027-01-01" },
      ],
    });
    const res = planFromIntents(raw, baseCtx);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.steps).toHaveLength(6);
    expect(res.steps.map((s) => s.kind)).toEqual([
      "payment.create",
      "payment.update",
      "compliance.create",
      "compliance.material.add",
      "compliance.material.status",
      "doc.create",
    ]);
    expect(describeStepChanges(res.steps[1]).length).toBe(2);
    expect(describeStepChanges(res.steps[4])[0]).toEqual({ field: "材料状态", before: "in_progress", after: "done" });
  });
});
