import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { addDays, dayFmt, mondayOf, parseDay, thisMondayStr, todayStr } from "@/lib/dates";
import { OPP_STAGE_ORDER } from "@/components/crm/crmMeta";
import { oppStageLabel, riskLevelLabel, useLocale } from "@/hooks/useLocale";

type AlertKind = "all" | "task" | "opp" | "sample" | "risk";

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
  };

  const toggleTask = trpc.task.toggle.useMutation({ onSuccess: invalidateAll });
  const rescheduleTask = trpc.task.reschedule.useMutation({ onSuccess: () => { invalidateAll(); setRescheduleId(null); } });
  const removeTask = trpc.task.remove.useMutation({ onSuccess: () => { invalidateAll(); setConfirmDelKey(null); } });
  const moveOpp = trpc.crm.opportunity.update.useMutation({ onSuccess: () => { invalidateAll(); setEditingOppId(null); setLostOppId(null); setLostReason(""); } });
  const logActivity = trpc.crm.activity.create.useMutation({ onSuccess: () => { invalidateAll(); setOppNote(""); setEditingOppId(null); } });
  const updateSample = trpc.crm.sample.update.useMutation({ onSuccess: invalidateAll });
  const resolveRisk = trpc.risk.setResolved.useMutation({ onSuccess: invalidateAll });
  const removeRisk = trpc.risk.remove.useMutation({ onSuccess: () => { invalidateAll(); setConfirmDelKey(null); } });

  const q = search.trim().toLowerCase();
  const tasks = (briefing?.overdueTasks ?? []).filter((t) => !q || t.title.toLowerCase().includes(q));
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
  const totalShown = (show("task") ? tasks.length : 0) + (show("opp") ? opps.length : 0) + (show("sample") ? samples.length : 0) + (show("risk") ? risks.length : 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="wb-pill-scroll" style={{ marginBottom: 4 }}>
        <button style={subPill(kind === "all")} onClick={() => setKind("all")}>{t("All", "全部")} ({tasks.length + opps.length + samples.length + risks.length})</button>
        <button style={subPill(kind === "task", tasks.length > 0)} onClick={() => setKind("task")}>{t("Overdue Tasks", "逾期任务")} ({tasks.length})</button>
        <button style={subPill(kind === "opp")} onClick={() => setKind("opp")}>{t("Stale Deals", "停滞商机")} ({opps.length})</button>
        <button style={subPill(kind === "sample", samples.length > 0)} onClick={() => setKind("sample")}>{t("Samples", "待回访样品")} ({samples.length})</button>
        <button style={subPill(kind === "risk", risks.length > 0)} onClick={() => setKind("risk")}>{t("Open Risks", "红灯风险")} ({risks.length})</button>
      </div>

      {totalShown === 0 && (
        <div style={{ padding: "24px 0", textAlign: "center", fontSize: 13, color: "#6F767E" }}>{t("— No matching alerts —", "— 当前无匹配预警事项 —")}</div>
      )}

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
