import { DESTRUCTIVE_KINDS, type Step } from "./commands";

export interface StepFieldChange {
  field: string;
  before: string | null;
  after: string | null;
}

export const STAGE_CHANGE_KINDS = new Set<Step["kind"]>([
  "opp.stage",
  "investor.stage",
  "supplier.stage",
  "contact.outreach",
]);

/** 必须手动逐条确认的高风险操作（删除 + 改阶段） */
export const MANUAL_CONFIRM_KINDS = new Set<Step["kind"]>([
  ...DESTRUCTIVE_KINDS,
  ...STAGE_CHANGE_KINDS,
]);

const fmtVal = (v: unknown): string | null =>
  v === null || v === undefined || v === "" ? null : typeof v === "boolean" ? (v ? "是" : "否") : String(v);

/** 从任意 Step 提取可读字段前后值（用于审批卡片展示与单测断言） */
export function describeStepChanges(s: Step): StepFieldChange[] {
  switch (s.kind) {
    case "task.done":
      return [{ field: "完成状态", before: fmtVal(s.before.done), after: fmtVal(s.done) }];
    case "task.update": {
      const out: StepFieldChange[] = [];
      if (s.patch.title !== undefined) out.push({ field: "标题", before: s.before.title, after: s.patch.title });
      if (s.patch.track !== undefined) out.push({ field: "业务线", before: s.before.track, after: s.patch.track });
      if (s.patch.priority !== undefined) out.push({ field: "优先级", before: `P${s.before.priority}`, after: `P${s.patch.priority}` });
      if (s.patch.dueDate !== undefined) out.push({ field: "截止日", before: fmtVal(s.before.dueDate), after: fmtVal(s.patch.dueDate) });
      return out;
    }
    case "task.create":
      return [
        { field: "任务", before: null, after: s.task.title },
        { field: "周次/业务线", before: null, after: `${s.weekOf} · ${s.task.track} · P${s.task.priority}` },
        ...(s.task.dueDate ? [{ field: "截止日", before: null, after: s.task.dueDate }] : []),
      ];
    case "task.remove":
      return [{ field: "删除任务", before: `${s.before.title}（${s.weekOf}）`, after: "（删除）" }];
    case "task.carry":
      return [{ field: "所属周", before: s.weekOf, after: s.targetWeekOf }];
    case "risk.resolve":
      return [{ field: "状态", before: s.before.resolved ? "已关闭" : "未解决", after: s.resolved ? "已关闭" : "未解决" }];
    case "risk.create":
      return [
        { field: "风险", before: null, after: `${s.risk.title}（${s.risk.level}）` },
        ...(s.risk.needFrom ? [{ field: "协同方", before: null, after: s.risk.needFrom }] : []),
      ];
    case "risk.remove":
      return [{ field: "删除风险", before: s.before.title, after: "（删除）" }];
    case "note.create":
      return [{ field: "新增便签", before: null, after: s.content }];
    case "note.remove":
      return [{ field: "删除便签", before: s.before.content, after: "（删除）" }];
    case "event.create":
      return [{ field: "新增日程", before: null, after: `${s.event.date} · ${s.event.title}` }];
    case "milestone.create":
      return [{ field: "里程碑", before: null, after: `${s.milestone.title}（目标 ${s.milestone.targetDate}）` }];
    case "offwork.set":
      return [{ field: "下班分钟数", before: fmtVal(s.before.minutes), after: String(s.minutes) }];
    case "opp.stage":
      return [
        { field: "商机阶段", before: s.before.stage, after: s.stage },
        ...(s.lostReason ? [{ field: "输单原因", before: null, after: s.lostReason }] : []),
      ];
    case "investor.stage":
      return [
        { field: "融资阶段", before: s.before.stage, after: s.stage },
        ...(s.progressNote ? [{ field: "进展备注", before: null, after: s.progressNote }] : []),
      ];
    case "supplier.stage":
      return [
        { field: "供应商阶段", before: s.before.stage, after: s.stage },
        ...(s.ndaSigned !== null ? [{ field: "NDA", before: null, after: fmtVal(s.ndaSigned) }] : []),
      ];
    case "contact.outreach":
      return [{ field: "触达阶段", before: fmtVal(s.before.outreachStage), after: s.outreachStage }];
    case "followup.log":
      return [
        { field: "跟进摘要", before: null, after: `${s.followup.title}（${s.followup.followDate}）` },
        ...(s.followup.nextActionAt ? [{ field: "下次跟进", before: null, after: s.followup.nextActionAt }] : []),
        { field: "联动建任务", before: null, after: s.followup.createTask ? "是" : "否" },
      ];
    case "payment.create":
      return [
        { field: "付款节点", before: null, after: `${s.payment.title} (${s.payment.currency} ${s.payment.amount ?? "待定"})` },
        ...(s.payment.dueDate ? [{ field: "到期日", before: null, after: s.payment.dueDate }] : []),
      ];
    case "payment.update": {
      const out: StepFieldChange[] = [];
      if (s.invoiceStatus) out.push({ field: "发票状态", before: s.before.invoiceStatus, after: s.invoiceStatus });
      if (s.paidStatus) out.push({ field: "款项状态", before: s.before.paidStatus, after: s.paidStatus });
      if (s.dueDate !== undefined) out.push({ field: "到期日", before: fmtVal(s.before.dueDate), after: fmtVal(s.dueDate) });
      return out;
    }
    case "compliance.create":
      return [
        { field: "合规/IP专项", before: null, after: `${s.compliance.title}（${s.compliance.category}）` },
        ...(s.compliance.dueDate ? [{ field: "关键日期", before: null, after: s.compliance.dueDate }] : []),
      ];
    case "compliance.material.add":
      return [
        { field: "准备材料", before: null, after: s.material.title },
        ...(s.material.owner ? [{ field: "责任方", before: null, after: s.material.owner }] : []),
        ...(s.material.dueDate ? [{ field: "截止日", before: null, after: s.material.dueDate }] : []),
      ];
    case "compliance.material.status":
      return [
        { field: "材料状态", before: s.before.status, after: s.status },
        ...(s.dueDate !== undefined ? [{ field: "截止日", before: fmtVal(s.before.dueDate), after: fmtVal(s.dueDate) }] : []),
      ];
    case "doc.create":
      return [
        { field: "协议/文件", before: null, after: `${s.doc.title}（${s.doc.signStatus}）` },
        ...(s.doc.expiresAt ? [{ field: "有效期", before: null, after: s.doc.expiresAt }] : []),
      ];
    default:
      return [{ field: "变更内容", before: null, after: s.label }];
  }
}
