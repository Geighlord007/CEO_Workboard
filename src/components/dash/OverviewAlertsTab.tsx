import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { addDays, dayFmt, mondayOf, parseDay, thisMondayStr, todayStr } from "@/lib/dates";
import { OPP_STAGE_ORDER } from "@/components/crm/crmMeta";
import { oppStageLabel, riskLevelLabel, useLocale } from "@/hooks/useLocale";
import {
  COMPLIANCE_STAGE_META,
  normalizeComplianceStage,
  DOC_SIGN_STATUS_META,
  PAYMENT_PAID_META,
  WAITING_ON_META,
  formatAmount,
  type DocSignStatus,
  type WaitingOn,
} from "@contracts/crm";

type AlertKind = "all" | "task" | "payment" | "compliance" | "supplier" | "doc" | "opp" | "sample" | "risk";

export function OverviewAlertsTab({
  isAdmin,
  search,
  onOpenAi,
}: {
  isAdmin: boolean;
  search: string;
  onOpenAi: (prompt: string) => void;
}) {
  const { locale, t } = useLocale();
  const [kind, setKind] = useState<AlertKind>("all");
  const [rescheduleId, setRescheduleId] = useState<number | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [editingOppId, setEditingOppId] = useState<number | null>(null);
  const [oppStage, setOppStage] = useState("identify");
  const [oppAmt, setOppAmt] = useState("");
  const [oppNext, setOppNext] = useState("");
  const [oppDue, setOppDue] = useState("");
  const [oppNote, setOppNote] = useState("");
  const [confirmDelKey, setConfirmDelKey] = useState<string | null>(null);
  const [lostOppId, setLostOppId] = useState<number | null>(null);
  const [lostReason, setLostReason] = useState("");
  const [archivingDocId, setArchivingDocId] = useState<number | null>(null);
  const [archiveUrl, setArchiveUrl] = useState("");

  const utils = trpc.useUtils();
  const { data: briefing } = trpc.ai.briefing.useQuery(undefined, { staleTime: 60_000 });

  const invalidateAll = () => {
    void utils.ai.briefing.invalidate();
    void utils.task.listWeek.invalidate();
    void utils.task.counts.invalidate();
    void utils.task.listDated.invalidate();
    void utils.risk.list.invalidate();
    void utils.crm.opportunity.list.invalidate();
    void utils.crm.opportunity.summary.invalidate();
    void utils.crm.sample.list.invalidate();
    void utils.crm.followup.recent.invalidate();
    void utils.crm.supplier.list.invalidate();
    void utils.crm.compliance.list.invalidate();
    void utils.crm.doc.listAll.invalidate();
  };

  const toggleTask = trpc.task.toggle.useMutation({ onSuccess: invalidateAll });
  const rescheduleTask = trpc.task.reschedule.useMutation({ onSuccess: () => { invalidateAll(); setRescheduleId(null); } });
  const removeTask = trpc.task.remove.useMutation({ onSuccess: () => { invalidateAll(); setConfirmDelKey(null); } });
  const moveOpp = trpc.crm.opportunity.update.useMutation({ onSuccess: () => { invalidateAll(); setEditingOppId(null); setLostOppId(null); setLostReason(""); } });
  const logActivity = trpc.crm.activity.create.useMutation({ onSuccess: () => { invalidateAll(); setOppNote(""); setEditingOppId(null); } });
  const updateSample = trpc.crm.sample.update.useMutation({ onSuccess: invalidateAll });
  const resolveRisk = trpc.risk.setResolved.useMutation({ onSuccess: invalidateAll });
  const removeRisk = trpc.risk.remove.useMutation({ onSuccess: () => { invalidateAll(); setConfirmDelKey(null); } });
  const updatePayment = trpc.crm.payment.update.useMutation({ onSuccess: invalidateAll });
  const updateMaterial = trpc.crm.compliance.material.update.useMutation({ onSuccess: invalidateAll });
  const updateDoc = trpc.crm.doc.update.useMutation({ onSuccess: invalidateAll });
  const updateSupplier = trpc.crm.supplier.update.useMutation({ onSuccess: invalidateAll });

  const q = search.trim().toLowerCase();
  const tasks = (briefing?.overdueTasks ?? []).filter((t) => !q || t.title.toLowerCase().includes(q));
  const payments = (briefing?.pendingPayments ?? []).filter((p) => !q || `${p.subjectName} ${p.title}`.toLowerCase().includes(q));
  const compliances = (briefing?.upcomingCompliance ?? []).filter((c) => !q || `${c.title} ${c.counterparty ?? ""} ${c.nextBlocker ?? ""}`.toLowerCase().includes(q));
  const overdueMats = (briefing?.overdueMaterials ?? []).filter((m) => !q || `${m.complianceTitle} ${m.title} ${m.owner ?? ""}`.toLowerCase().includes(q));
  const suppliers = (briefing?.staleSuppliers ?? []).filter((s) => !q || `${s.name} ${s.nextAction ?? ""} ${s.waitingWho ?? ""}`.toLowerCase().includes(q));
  const staleDocs = (briefing?.staleDocs ?? []).filter((d) => !q || `${d.title} ${d.subjectName}`.toLowerCase().includes(q));
  const opps = (briefing?.staleOpportunities ?? []).filter((o) => !q || `${o.accountName} ${o.title} ${o.stage}`.toLowerCase().includes(q));
  const samples = (briefing?.pendingSamples ?? []).filter((s) => !q || `${s.accountName ?? ""} ${s.title}`.toLowerCase().includes(q));
  const risks = (briefing?.openRisks ?? []).filter((r) => !q || `${r.title} ${r.needFrom ?? ""}`.toLowerCase().includes(q));

  const subPill = (on: boolean, danger?: boolean): React.CSSProperties => ({
    padding: "4px 11px",
    borderRadius: 999,
    border: "none",
    fontSize: 12,
    fontWeight: 500,
    cursor: "pointer",
    flexShrink: 0,
    whiteSpace: "nowrap",
    background: on ? "#1F2128" : danger ? "#FDECEC" : "#F5F6F8",
    color: on ? "#FFFFFF" : danger ? "#D64545" : "#6F767E",
  });

  const stepOpp = (o: { id: number; stage: string }, dir: -1 | 1) => {
    const cur = OPP_STAGE_ORDER.indexOf(o.stage as (typeof OPP_STAGE_ORDER)[number]);
    const next = OPP_STAGE_ORDER[(cur >= 0 ? cur : 0) + dir];
    if (!next) return;
    if (next === "lost") {
      setLostOppId(o.id);
      setLostReason("");
      return;
    }
    moveOpp.mutate({ id: o.id, patch: { stage: next } });
  };

  const openOppEditor = (o: (typeof opps)[number]) => {
    if (editingOppId === o.id) {
      setEditingOppId(null);
      return;
    }
    setEditingOppId(o.id);
    setOppStage(o.stage);
    setOppAmt(o.amountCny != null ? String(o.amountCny) : "");
    setOppNext(o.nextAction ?? "");
    setOppDue(o.nextActionDue ?? "");
    setOppNote("");
  };

  const plus3 = dayFmt(addDays(new Date(), 3));
  const plus7 = dayFmt(addDays(new Date(), 7));
  const show = (k: Exclude<AlertKind, "all">) => kind === "all" || kind === k;
  const allTotal = tasks.length + payments.length + compliances.length + suppliers.length + staleDocs.length + opps.length + samples.length + risks.length;
  const totalShown =
    (show("task") ? tasks.length : 0) +
    (show("payment") ? payments.length : 0) +
    (show("compliance") ? compliances.length + overdueMats.length : 0) +
    (show("supplier") ? suppliers.length : 0) +
    (show("doc") ? staleDocs.length : 0) +
    (show("opp") ? opps.length : 0) +
    (show("sample") ? samples.length : 0) +
    (show("risk") ? risks.length : 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="wb-pill-scroll" style={{ marginBottom: 4 }}>
        <button style={subPill(kind === "all")} onClick={() => setKind("all")}>{t("All", "全部")} ({allTotal})</button>
        <button style={subPill(kind === "task", tasks.length > 0)} onClick={() => setKind("task")}>{t("Overdue Tasks", "逾期任务")} ({tasks.length})</button>
        <button style={subPill(kind === "payment", payments.length > 0)} onClick={() => setKind("payment")}>{t("Payments", "付款开票")} ({payments.length})</button>
        <button style={subPill(kind === "compliance", compliances.length + overdueMats.length > 0)} onClick={() => setKind("compliance")}>{t("Compliance/IP", "合规/材料")} ({compliances.length})</button>
        <button style={subPill(kind === "supplier", suppliers.length > 0)} onClick={() => setKind("supplier")}>{t("Suppliers", "待跟进供应商")} ({suppliers.length})</button>
        <button style={subPill(kind === "doc", staleDocs.length > 0)} onClick={() => setKind("doc")}>{t("Contracts", "协议签署")} ({staleDocs.length})</button>
        <button style={subPill(kind === "opp")} onClick={() => setKind("opp")}>{t("Stale Deals", "停滞商机")} ({opps.length})</button>
        <button style={subPill(kind === "sample", samples.length > 0)} onClick={() => setKind("sample")}>{t("Samples", "待回访样品")} ({samples.length})</button>
        <button style={subPill(kind === "risk", risks.length > 0)} onClick={() => setKind("risk")}>{t("Open Risks", "红灯风险")} ({risks.length})</button>
      </div>

      {totalShown === 0 && (
        <div style={{ padding: "24px 0", textAlign: "center", fontSize: 13, color: "#6F767E" }}>{t("— No matching alerts —", "— 当前无匹配预警事项 —")}</div>
      )}

      {show("payment") && payments.map((p) => {
        const st = PAYMENT_PAID_META[p.paidStatus] ?? PAYMENT_PAID_META.pending;
        return (
          <div key={`p-${p.id}`} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 14px", borderRadius: 12, background: "#FEF4E6", fontSize: 13 }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: "#B56A00" }}>{p.direction === "payable" ? "待付款" : "待回款"}</span>
            <span style={{ flex: 1, minWidth: 180, fontWeight: 500, color: "#1F2128" }}>{p.subjectName} · {p.title}</span>
            <span className="font-dot" style={{ fontSize: 12.5, fontWeight: 600 }}>{formatAmount(p.amount, p.currency)}</span>
            <span style={{ fontSize: 11.5, color: st.color }}>{p.dueDate ?? st.zh}</span>
            <button className="nbtn" style={{ background: "#FFFFFF", color: "#138A53", fontWeight: 600 }} onClick={() => updatePayment.mutate({ id: p.id, patch: { paidStatus: "settled" } })}>✓ 标已核销</button>
            <button className="nbtn" style={{ background: "#FFFFFF" }} onClick={() => updatePayment.mutate({ id: p.id, patch: { dueDate: plus7 } })}>+7天</button>
          </div>
        );
      })}

      {show("compliance") && overdueMats.map((m) => (
        <div key={`cm-${m.id}`} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 14px", borderRadius: 12, background: "#FDECEC", fontSize: 13 }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: "#D64545" }}>{m.status === "blocked" ? "材料卡点" : "材料临期/逾期"}</span>
          <span style={{ flex: 1, minWidth: 180, fontWeight: 500, color: "#1F2128" }}>{m.complianceTitle} · {m.title}{m.owner ? `（${m.owner}）` : ""}</span>
          {m.dueDate && <span className="font-dot" style={{ fontSize: 12, color: m.isOverdue ? "#D64545" : "#6F767E" }}>{m.dueDate}</span>}
          <button className="nbtn" style={{ background: "#FFFFFF", color: "#138A53", fontWeight: 600 }} onClick={() => updateMaterial.mutate({ id: m.id, patch: { status: "done" } })}>✓ 标已齐备</button>
          <button className="nbtn" style={{ background: "#FFFFFF" }} onClick={() => updateMaterial.mutate({ id: m.id, patch: { dueDate: plus7 } })}>+7天</button>
        </div>
      ))}

      {show("compliance") && compliances.map((c) => {
        const st = COMPLIANCE_STAGE_META[normalizeComplianceStage(c.stage)];
        return (
          <div key={`c-${c.id}`} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 14px", borderRadius: 12, background: c.stage === "restricted" ? "#FDECEC" : "#F5F6F8", fontSize: 13 }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: st.color }}>法规申报 · {st.short}</span>
            <span style={{ flex: 1, minWidth: 180, fontWeight: 500 }}>{c.title}{c.counterparty ? ` · ${c.counterparty}` : ""}</span>
            {c.materialTotal > 0 && <span style={{ fontSize: 11.5, color: "#4B57E8", fontWeight: 500 }}>材料 {c.materialDone}/{c.materialTotal}</span>}
            {c.dueDate && <span className="font-dot" style={{ fontSize: 12, color: "#6F767E" }}>{c.dueDate}</span>}
            <button className="nbtn" style={{ padding: "4px 8px", color: "#4B57E8", background: "#EEF0FD", borderColor: "#D8DDFB" }} onClick={() => onOpenAi(`帮我检查合规专项「${c.title}」的材料准备缺口并起草催办`)}>✦</button>
          </div>
        );
      })}

      {show("supplier") && suppliers.map((s) => {
        const wm = s.waitingOn && s.waitingOn !== "none" ? WAITING_ON_META[s.waitingOn as WaitingOn] : null;
        return (
          <div key={`sup-${s.id}`} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 14px", borderRadius: 12, background: s.waitingOn === "me" ? "#FDECEC" : "#F5F6F8", fontSize: 13 }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: wm?.color ?? "#6F767E" }}>{wm ? `供应商·${wm.zh}` : "待跟进供应商"}</span>
            <span style={{ flex: 1, minWidth: 180, fontWeight: 500 }}>{s.name}{s.nextAction ? ` · ${s.nextAction}` : ""}</span>
            {s.nextActionDue && <span className="font-dot" style={{ fontSize: 12, color: "#6F767E" }}>{s.nextActionDue}</span>}
            <button className="nbtn" style={{ background: "#FFFFFF" }} onClick={() => updateSupplier.mutate({ id: s.id, patch: { waitingOn: "none", nextActionDue: plus7 } })}>+7天跟进</button>
            <button className="nbtn" style={{ padding: "4px 8px", color: "#4B57E8", background: "#EEF0FD", borderColor: "#D8DDFB" }} onClick={() => onOpenAi(`查看供应商「${s.name}」的跟进与卡点，起草催办邮件`)}>✦</button>
          </div>
        );
      })}

      {show("doc") && staleDocs.map((d) => {
        const ds = DOC_SIGN_STATUS_META[(d.signStatus as DocSignStatus) || "draft"] ?? DOC_SIGN_STATUS_META.draft;
        const isArchiving = archivingDocId === d.id;
        return (
          <div key={`doc-${d.id}`} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "10px 14px", borderRadius: 12, background: d.signStatus === "waiting_us" ? "#FDECEC" : d.missingArchive ? "#FEF4E6" : "#F5F6F8", fontSize: 13 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: d.missingArchive ? "#B56A00" : ds.color }}>
                {d.missingArchive ? `合同·待补云盘归档` : `合同·${ds.zh}`}
              </span>
              <span style={{ flex: 1, minWidth: 180, fontWeight: 500 }}>{d.subjectName} · {d.title}</span>
              {d.expiresAt && <span className="font-dot" style={{ fontSize: 12, color: "#6F767E" }}>到期 {d.expiresAt}</span>}
              {d.missingArchive && (
                <button className="nbtn" style={{ background: "#FFFFFF", color: "#B56A00", fontWeight: 600 }} onClick={() => { setArchivingDocId(isArchiving ? null : d.id); setArchiveUrl(d.url ?? ""); }}>
                  {isArchiving ? "取消" : "补云盘链接"}
                </button>
              )}
              {d.signStatus !== "signed" && (
                <button className="nbtn" style={{ background: "#FFFFFF", color: "#138A53", fontWeight: 600 }} onClick={() => updateDoc.mutate({ id: d.id, patch: { signStatus: "signed" } })}>✓ 标已双签</button>
              )}
              {d.url && <a href={d.url} target="_blank" rel="noopener noreferrer" className="nbtn" style={{ background: "#FFFFFF", textDecoration: "none", color: "#138A53" }}>云盘 ↗</a>}
              {d.threadUrl && <a href={d.threadUrl} target="_blank" rel="noopener noreferrer" className="nbtn" style={{ background: "#FFFFFF", textDecoration: "none", color: "#4B57E8" }}>邮箱原件 ↗</a>}
            </div>
            {isArchiving && (
              <div style={{ display: "flex", gap: 6, alignItems: "center", paddingTop: 6, borderTop: "1px dashed #E5C79B" }}>
                <input
                  className="ninput"
                  style={{ flex: 1, background: "#FFFFFF", fontSize: 12 }}
                  placeholder="粘贴该合同的 Google Drive 归档链接…"
                  value={archiveUrl}
                  onChange={(e) => setArchiveUrl(e.target.value)}
                />
                <button
                  className="nbtn nbtn-accent"
                  disabled={!archiveUrl.trim() || updateDoc.isPending}
                  onClick={() => {
                    updateDoc.mutate({ id: d.id, patch: { url: archiveUrl.trim() } });
                    setArchivingDocId(null);
                    setArchiveUrl("");
                  }}
                >
                  保存归档
                </button>
              </div>
            )}
          </div>
        );
      })}

      {show("task") && tasks.map((tItem) => (
        <div key={`t-${tItem.id}`} style={{ display: "flex", flexDirection: "column", gap: 8, padding: "10px 14px", borderRadius: 12, background: "#FDECEC", fontSize: 13 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: "#D64545" }}>{t("Overdue Task", "逾期任务")}</span>
            <span style={{ flex: 1, minWidth: 160, fontWeight: 500, color: "#1F2128" }}>{tItem.title}</span>
            <span className="font-dot" style={{ fontSize: 12, color: "#D64545" }}>{tItem.dueDate}</span>
            <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
              <button className="nbtn" style={{ background: "#FFFFFF", borderColor: "#E5E7EB", color: "#138A53", fontWeight: 600 }} disabled={toggleTask.isPending} onClick={() => toggleTask.mutate({ id: tItem.id, done: true, day: todayStr() })}>✓ {t("Done", "完成")}</button>
              <button className="nbtn" style={{ background: "#FFFFFF", borderColor: "#E5E7EB" }} disabled={rescheduleTask.isPending} onClick={() => rescheduleTask.mutate({ id: tItem.id, weekOf: thisMondayStr(), dueDate: plus3 })}>→ {t("This Week", "顺延本周")}</button>
              <button className="nbtn" style={{ background: "#FFFFFF", borderColor: "#E5E7EB" }} onClick={() => { setRescheduleId(rescheduleId === tItem.id ? null : tItem.id); setRescheduleDate(plus3); }}>{t("Reschedule", "改日期")}</button>
              {isAdmin && (
                confirmDelKey === `task-${tItem.id}` ? (
                  <>
                    <button className="nbtn" style={{ background: "#D64545", color: "#FFFFFF", borderColor: "#D64545" }} disabled={removeTask.isPending} onClick={() => removeTask.mutate({ id: tItem.id })}>{t("Delete?", "确认删?")}</button>
                    <button className="nbtn" onClick={() => setConfirmDelKey(null)}>{t("Cancel", "取消")}</button>
                  </>
                ) : (
                  <button className="nicon nicon-danger" title={t("Delete Task", "删除任务")} onClick={() => setConfirmDelKey(`task-${tItem.id}`)}>×</button>
                )
              )}
              <button className="nbtn" style={{ padding: "4px 8px", color: "#4B57E8", background: "#EEF0FD", borderColor: "#D8DDFB" }} title={t("Ask AI", "问 AI 助手")} onClick={() => onOpenAi(t(`Overdue task "${tItem.title}" (id=${tItem.id}): suggest reschedule or breakdown.`, `任务「${tItem.title}」(id=${tItem.id}) 已逾期，帮我分析顺延或拆解方案`))}>✦</button>
            </div>
          </div>
          {rescheduleId === tItem.id && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", paddingTop: 6, borderTop: "1px dashed #F5C2C2" }}>
              <span style={{ fontSize: 12, color: "#6F767E" }}>{t("New due date:", "新截止日：")}</span>
              <input type="date" className="ninput" style={{ width: 150, background: "#FFFFFF" }} value={rescheduleDate} onChange={(e) => setRescheduleDate(e.target.value)} />
              <button className="nbtn nbtn-accent" disabled={!rescheduleDate || rescheduleTask.isPending} onClick={() => rescheduleTask.mutate({ id: tItem.id, weekOf: dayFmt(mondayOf(parseDay(rescheduleDate))), dueDate: rescheduleDate })}>{t("Save", "保存")}</button>
              <button className="nbtn" onClick={() => setRescheduleId(null)}>{t("Cancel", "取消")}</button>
            </div>
          )}
        </div>
      ))}

      {show("risk") && risks.map((r) => (
        <div key={`r-${r.id}`} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 14px", borderRadius: 12, background: "#FFF7ED", fontSize: 13 }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: "#C2410C" }}>{t("Risk", "红灯风险")} · {riskLevelLabel(r.level, locale)}</span>
          <span style={{ flex: 1, minWidth: 160, fontWeight: 500, color: "#1F2128" }}>
            {r.title}{r.needFrom ? <span style={{ color: "#C2410C", fontSize: 12, marginLeft: 8 }}>→ {t("Need", "需")} {r.needFrom}</span> : null}
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button className="nbtn" style={{ background: "#FFFFFF", color: "#138A53", fontWeight: 600 }} onClick={() => resolveRisk.mutate({ id: r.id, resolved: true })}>✓ {t("Resolved", "已解决")}</button>
            {isAdmin && (
              confirmDelKey === `risk-${r.id}` ? (
                <>
                  <button className="nbtn" style={{ background: "#D64545", color: "#FFFFFF", borderColor: "#D64545" }} disabled={removeRisk.isPending} onClick={() => removeRisk.mutate({ id: r.id })}>{t("Delete?", "确认删?")}</button>
                  <button className="nbtn" onClick={() => setConfirmDelKey(null)}>{t("Cancel", "取消")}</button>
                </>
              ) : (
                <button className="nicon nicon-danger" title={t("Delete Risk", "删除风险")} onClick={() => setConfirmDelKey(`risk-${r.id}`)}>×</button>
              )
            )}
          </div>
          <button className="nbtn" style={{ padding: "4px 8px", color: "#4B57E8", background: "#EEF0FD", borderColor: "#D8DDFB" }} title={t("Ask AI", "问 AI 助手")} onClick={() => onOpenAi(t(`How should we unblock risk "${r.title}"?`, `红灯风险「${r.title}」如何推动解决？`))}>✦</button>
        </div>
      ))}

      {show("opp") && opps.map((o) => (
        <div key={`o-${o.id}`} style={{ display: "flex", flexDirection: "column", gap: 8, padding: "10px 14px", borderRadius: 12, background: "#F5F6F8", fontSize: 13 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: "#4B57E8" }}>{t("Stale Deal", "停滞商机")}</span>
            <span style={{ flex: 1, minWidth: 160, fontWeight: 500, color: "#1F2128" }}>{o.accountName} · {o.title}</span>
            <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "#FFFFFF", color: "#6F767E", fontWeight: 500 }}>
              {oppStageLabel(o.stage, locale)}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <button className="nicon" title={t("Previous stage", "回退阶段")} onClick={() => stepOpp(o, -1)}>◀</button>
              <button className="nicon" title={t("Next stage", "推进阶段")} onClick={() => stepOpp(o, 1)}>▶</button>
              <button className="nbtn" style={{ background: "#FFFFFF", borderColor: "#E5E7EB", fontWeight: 600 }} onClick={() => openOppEditor(o)}>✎ {t("Update", "处理")}</button>
            </div>
            <button className="nbtn" style={{ padding: "4px 8px", color: "#4B57E8", background: "#EEF0FD", borderColor: "#D8DDFB" }} title={t("Ask AI", "问 AI 助手")} onClick={() => onOpenAi(t(`Deal "${o.title}" stalled: check "${o.accountName}" notes and draft next step.`, `商机「${o.title}」停滞，帮我查「${o.accountName}」跟进记录并起草下一步`))}>✦</button>
          </div>
          {lostOppId === o.id && (
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", padding: "8px 10px", borderRadius: 10, background: "#FDECEC" }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "#D64545" }}>{t("Lost reason:", "标记输单：")}</span>
              <input className="ninput" style={{ flex: 1, minWidth: 180, background: "#FFFFFF" }} placeholder={t("Reason (required)…", "请输入输单原因（必填）…")} value={lostReason} onChange={(e) => setLostReason(e.target.value)} />
              <button className="nbtn nbtn-accent" disabled={!lostReason.trim() || moveOpp.isPending} onClick={() => moveOpp.mutate({ id: o.id, patch: { stage: "lost", lostReason: lostReason.trim() } })}>{t("Confirm Lost", "确认输单")}</button>
              <button className="nbtn" onClick={() => setLostOppId(null)}>{t("Cancel", "取消")}</button>
            </div>
          )}
          {editingOppId === o.id && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "10px 12px", borderRadius: 10, background: "#FFFFFF", border: "1px solid #E5E7EB" }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <select className="nselect" value={oppStage} onChange={(e) => setOppStage(e.target.value)} style={{ width: 140 }}>
                  {OPP_STAGE_ORDER.map((s) => <option key={s} value={s}>{oppStageLabel(s, locale)}</option>)}
                </select>
                <input className="ninput" type="number" placeholder={t("Amount (CNY)", "金额(元)")} value={oppAmt} onChange={(e) => setOppAmt(e.target.value)} style={{ width: 115 }} />
                <input className="ninput" placeholder={t("Next action…", "下一步行动…")} value={oppNext} onChange={(e) => setOppNext(e.target.value)} style={{ flex: 1, minWidth: 150 }} />
                <input className="ninput" type="date" value={oppDue} onChange={(e) => setOppDue(e.target.value)} style={{ width: 140 }} />
                <button className="nbtn nbtn-accent" disabled={moveOpp.isPending} onClick={() => {
                  if (oppStage === "lost") { setLostOppId(o.id); setLostReason(""); return; }
                  moveOpp.mutate({
                    id: o.id,
                    patch: { stage: oppStage as (typeof OPP_STAGE_ORDER)[number], amountCny: oppAmt ? Number(oppAmt) : null, nextAction: oppNext.trim() || null, nextActionDue: oppDue || null },
                  });
                }}>{t("Save", "保存更新")}</button>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <input className="ninput" placeholder={t("Or log a quick follow-up note (clears stale flag)…", "或直接记一条沟通跟进（自动刷新停滞状态）…")} value={oppNote} onChange={(e) => setOppNote(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
                <button className="nbtn" disabled={!oppNote.trim() || logActivity.isPending} onClick={() => logActivity.mutate({ subjectType: "opportunity", subjectId: o.id, kind: "other", summary: oppNote.trim(), nextActionAt: oppDue || null })}>{t("Log Note", "记跟进")}</button>
                <button className="nbtn" onClick={() => setEditingOppId(null)}>{t("Close", "收起")}</button>
              </div>
            </div>
          )}
        </div>
      ))}

      {show("sample") && samples.map((s) => (
        <div key={`s-${s.id}`} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "10px 14px", borderRadius: 12, background: "#F5F6F8", fontSize: 13 }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: "#D64545" }}>{t("Sample Follow-up", "待回访样品")}</span>
          <span style={{ flex: 1, minWidth: 160, fontWeight: 500 }}>{s.accountName ? `${s.accountName} · ` : ""}{s.title}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
            <button className="nbtn" style={{ background: "#FFFFFF", color: "#138A53", fontWeight: 600 }} onClick={() => updateSample.mutate({ id: s.id, patch: { status: "passed" } })}>✓ {t("Passed", "通过")}</button>
            <button className="nbtn" style={{ background: "#FFFFFF", color: "#D64545" }} onClick={() => updateSample.mutate({ id: s.id, patch: { status: "failed" } })}>✕ {t("Failed", "未通过")}</button>
            <button className="nbtn" style={{ background: "#FFFFFF" }} onClick={() => updateSample.mutate({ id: s.id, patch: { status: "retest" } })}>{t("Retest", "重测")}</button>
            <button className="nbtn" style={{ background: "#FFFFFF" }} onClick={() => updateSample.mutate({ id: s.id, patch: { followUpAt: plus7 } })}>{t("+7d", "+7天回访")}</button>
          </div>
          <button className="nbtn" style={{ padding: "4px 8px", color: "#4B57E8", background: "#EEF0FD", borderColor: "#D8DDFB" }} title={t("Ask AI", "问 AI 助手")} onClick={() => onOpenAi(t(`Suggest next follow-up for sample "${s.title}".`, `帮我分析样品「${s.title}」的回访与后续推进`))}>✦</button>
        </div>
      ))}
    </div>
  );
}
