import { describe, expect, it } from "vitest";
import { DESTRUCTIVE_KINDS } from "../../contracts/commands";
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
});
