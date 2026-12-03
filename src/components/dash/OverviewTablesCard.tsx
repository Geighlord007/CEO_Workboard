import { useMemo, useState } from "react";
import { trpc } from "@/providers/trpc";
import { todayStr } from "@/lib/dates";
import { OPP_STAGE_ORDER } from "@/components/crm/crmMeta";
import { fmtCurrency, oppStageLabel, relStageLabel, supCatLabel, useLocale } from "@/hooks/useLocale";
import { CMD_INVESTOR_STAGES } from "@contracts/commands";
import { STAGE_FLOW, WAITING_ON_META, formatAmount, isArchivedStage, type WaitingOn } from "@contracts/crm";
import { OverviewAlertsTab } from "./OverviewAlertsTab";

export type OverviewTab = "opps" | "investors" | "suppliers" | "followups" | "alerts";

const FOLLOWUP_META: Record<string, { en: string; zh: string; bg: string; fg: string }> = {
  account: { en: "Account", zh: "客户", bg: "#EEF2FF", fg: "#4B57E8" },
  supplier: { en: "Supplier", zh: "供应商", bg: "#E7F7EF", fg: "#138A53" },
  investor: { en: "Investor", zh: "投资人", bg: "#F3F4F6", fg: "#1F2128" },
  contact: { en: "Contact", zh: "人脉", bg: "#F5F6F8", fg: "#6F767E" },
};
const INV_RANK: Record<string, number> = {
  closing: 0, ts: 1, dd: 2, pitched: 3, deck: 4, contacted: 5, funded: 6, declined: 7, withdrawn: 8, to_contact: 9,
};
const SUP_RANK: Record<string, number> = {
  executing: 0, contract: 1, nda: 2, quoting: 3, contacting: 4, prospecting: 5, completed: 6, terminated: 7,
};

export function OverviewTablesCard({
  isAdmin, activeTab, onTabChange, onOpenAi,
}: {
  isAdmin: boolean;
  activeTab: OverviewTab;
  onTabChange: (t: OverviewTab) => void;
  onOpenAi: (prompt: string) => void;
}) {
  const { locale, isEn, t } = useLocale();
  const [search, setSearch] = useState("");
  const [oppFilter, setOppFilter] = useState("all");
  const [editingOppId, setEditingOppId] = useState<number | null>(null);
  const [oppStage, setOppStage] = useState("identify");
  const [oppAmt, setOppAmt] = useState("");
  const [oppNext, setOppNext] = useState("");
  const [oppDue, setOppDue] = useState("");
  const [oppNote, setOppNote] = useState("");
  const [lostTargetId, setLostTargetId] = useState<number | null>(null);
  const [lostReason, setLostReason] = useState("");
  const [invFilter, setInvFilter] = useState("active");
  const [showAllInv, setShowAllInv] = useState(false);
  const [supStageFilter, setSupStageFilter] = useState("active");
  const [supCatFilter, setSupCatFilter] = useState("all");
  const [showAllSup, setShowAllSup] = useState(false);
  const [newSupName, setNewSupName] = useState("");
  const [followupFilter, setFollowupFilter] = useState("all");
  const [followupTarget, setFollowupTarget] = useState<{ type: "investor" | "supplier"; id: number; name: string } | null>(null);
  const [followupTitle, setFollowupTitle] = useState("");
  const [followupNote, setFollowupNote] = useState("");
  const utils = trpc.useUtils();
  const { data: opps } = trpc.crm.opportunity.list.useQuery({});
  const { data: accounts } = trpc.crm.account.list.useQuery();
  const { data: suppliers } = trpc.crm.supplier.list.useQuery();
  const { data: investors } = trpc.crm.investor.list.useQuery();
  const { data: briefing } = trpc.ai.briefing.useQuery(undefined, { staleTime: 60_000 });
  const { data: recentFollowups } = trpc.crm.followup.recent.useQuery({ limit: 30 });

  const refreshAll = () => {
    void utils.ai.briefing.invalidate();
    void utils.crm.opportunity.list.invalidate();
    void utils.crm.opportunity.summary.invalidate();
    void utils.crm.supplier.list.invalidate();
    void utils.crm.investor.list.invalidate();
    void utils.crm.followup.recent.invalidate();
  };
  const moveOpp = trpc.crm.opportunity.update.useMutation({ onSuccess: () => { refreshAll(); setEditingOppId(null); setLostTargetId(null); setLostReason(""); } });
  const logActivity = trpc.crm.activity.create.useMutation({ onSuccess: () => { refreshAll(); setOppNote(""); setEditingOppId(null); } });
  const setRelStage = trpc.crm.relationship.setStage.useMutation({ onSuccess: refreshAll });
  const createSup = trpc.crm.relationship.create.useMutation({ onSuccess: () => { refreshAll(); setNewSupName(""); } });
  const updateInv = trpc.crm.investor.update.useMutation({ onSuccess: refreshAll });
  const createFollowup = trpc.crm.followup.create.useMutation({ onSuccess: () => { refreshAll(); setFollowupTitle(""); setFollowupNote(""); setFollowupTarget(null); } });

  const accName = useMemo(() => new Map((accounts ?? []).map((a) => [a.id, a.name])), [accounts]);
  const openOpps = useMemo(() => (opps ?? []).filter((o) => o.stage !== "won" && o.stage !== "lost"), [opps]);
  const sortedInvestors = useMemo(() => (investors ?? []).slice().sort((a, b) => {
    const d = (INV_RANK[a.stage] ?? 9) - (INV_RANK[b.stage] ?? 9);
    return d !== 0 ? d : (b.lastContactAt ?? "").localeCompare(a.lastContactAt ?? "");
  }), [investors]);
  const activeInvCount = useMemo(() => sortedInvestors.filter((i) => !["to_contact", "funded", "declined", "withdrawn"].includes(i.stage)).length, [sortedInvestors]);
  const sortedSuppliers = useMemo(() => (suppliers ?? []).slice().sort((a, b) => {
    const d = (SUP_RANK[a.stage] ?? 9) - (SUP_RANK[b.stage] ?? 9);
    return d !== 0 ? d : b.updatedAt.getTime() - a.updatedAt.getTime();
  }), [suppliers]);
  const supCategories = useMemo(() => Array.from(new Set((suppliers ?? []).map((s) => s.category).filter(Boolean) as string[])).sort(), [suppliers]);
  const activeSupCount = useMemo(() => sortedSuppliers.filter((s) => !isArchivedStage("supplier", s.stage)).length, [sortedSuppliers]);

  const alertCount =
    (briefing?.overdueTasks.length ?? 0) +
    (briefing?.staleOpportunities.length ?? 0) +
    (briefing?.staleSuppliers?.length ?? 0) +
    (briefing?.pendingPayments?.length ?? 0) +
    (briefing?.upcomingCompliance?.length ?? 0) +
    (briefing?.staleDocs?.length ?? 0) +
    (briefing?.pendingSamples.length ?? 0) +
    (briefing?.openRisks.length ?? 0);
  const q = search.trim().toLowerCase();
  const posOpp = (s: string) => Math.max(0, OPP_STAGE_ORDER.indexOf(s as (typeof OPP_STAGE_ORDER)[number]));
  const stepOpp = (o: { id: number; stage: string }, dir: -1 | 1) => {
    const next = OPP_STAGE_ORDER[posOpp(o.stage) + dir];
    if (!next) return;
    if (next === "lost") {
      setLostTargetId(o.id);
      setLostReason("");
      return;
    }
    moveOpp.mutate({ id: o.id, patch: { stage: next } });
  };
  const supplierFlow = STAGE_FLOW.supplier;
  const stepSup = (s: { id: number; stage: string }, dir: -1 | 1) => {
    const cur = supplierFlow.stages.indexOf(s.stage);
    const next = supplierFlow.stages[cur + dir];
    if (next) setRelStage.mutate({ type: "supplier", id: s.id, stage: next });
  };
  const pillBtn = (on: boolean, danger?: boolean): React.CSSProperties => ({
    padding: "6px 13px", borderRadius: 999, border: "none", fontSize: 12, fontWeight: 500, cursor: "pointer", whiteSpace: "nowrap",
    background: on ? "#1F2128" : danger ? "#FDECEC" : "#F5F6F8",
    color: on ? "#FFFFFF" : danger ? "#D64545" : "#6F767E",
  });
  const subPill = (on: boolean): React.CSSProperties => ({
    padding: "4px 10px", borderRadius: 999, border: "none", fontSize: 12, fontWeight: 500, cursor: "pointer", whiteSpace: "nowrap",
    background: on ? "#1F2128" : "#F5F6F8", color: on ? "#FFFFFF" : "#6F767E",
  });
  const tabs: { key: OverviewTab; label: string }[] = [
    { key: "opps", label: `${t("Deals", "进行中商机")} (${openOpps.length})` },
    { key: "investors", label: `${t("Investors", "重点投资人")} (${activeInvCount})` },
    { key: "suppliers", label: `${t("Suppliers", "关键供应商")} (${activeSupCount}/${sortedSuppliers.length})` },
    { key: "followups", label: `${t("Follow-ups", "最近跟进")} (${recentFollowups?.length ?? 0})` },
    { key: "alerts", label: `${t("Alerts", "待处理预警")} (${alertCount})` },
  ];

  const filteredOpps = openOpps.filter((o) => (oppFilter === "all" || o.stage === oppFilter) && (!q || `${accName.get(o.accountId) ?? ""} ${o.title} ${o.stage}`.toLowerCase().includes(q)));
  const filteredInv = sortedInvestors.filter((i) => {
    const stageOk = invFilter === "all" ? true : invFilter === "active" ? !["to_contact", "funded", "declined", "withdrawn"].includes(i.stage) : i.stage === invFilter;
    return stageOk && (!q || `${i.name} ${i.firm ?? ""} ${i.stage} ${i.round ?? ""}`.toLowerCase().includes(q));
  });
  const shownInv = showAllInv ? filteredInv : filteredInv.slice(0, 20);
  const filteredSup = sortedSuppliers.filter((s) => {
    const stageOk = supStageFilter === "all" ? true : supStageFilter === "active" ? !isArchivedStage("supplier", s.stage) : s.stage === supStageFilter;
    const catOk = supCatFilter === "all" || s.category === supCatFilter;
    return stageOk && catOk && (!q || `${s.name} ${s.stage} ${s.category ?? ""} ${s.tags ?? ""}`.toLowerCase().includes(q));
  });
  const shownSup = showAllSup ? filteredSup : filteredSup.slice(0, 20);
  const filteredFollowups = (recentFollowups ?? []).filter((f) => (followupFilter === "all" || f.entityType === followupFilter) && (!q || `${f.entityName} ${f.title} ${f.followDate}`.toLowerCase().includes(q)));

  return (
    <div className="ncard wb-card-pad">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
        <div className="wb-pill-scroll" style={{ flex: "1 1 520px", minWidth: 0 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128", marginRight: 6, whiteSpace: "nowrap" }}>{t("Action Queue", "重点推进清单")}</span>
          {tabs.map((tb) => (
            <button key={tb.key} onClick={() => onTabChange(tb.key)} style={pillBtn(activeTab === tb.key, tb.key === "alerts")}>{tb.label}</button>
          ))}
        </div>
        <input className="ninput" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Search name, stage, tag…", "搜索名称 / 阶段 / 标签…")} style={{ width: "min(230px, 100%)", borderRadius: 999, padding: "7px 14px" }} />
      </div>

      <div style={{ overflowX: "auto" }}>
        {activeTab === "opps" && (
          <div>
            <div className="wb-pill-scroll" style={{ marginBottom: 10 }}>
              <button style={subPill(oppFilter === "all")} onClick={() => setOppFilter("all")}>{t("All", "全部")} ({openOpps.length})</button>
              {OPP_STAGE_ORDER.filter((s) => s !== "won" && s !== "lost").map((s) => {
                const cnt = openOpps.filter((o) => o.stage === s).length;
                return cnt > 0 ? <button key={s} style={subPill(oppFilter === s)} onClick={() => setOppFilter(s)}>{oppStageLabel(s, locale)} ({cnt})</button> : null;
              })}
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead><tr style={{ background: "#F5F6F8", color: "#6F767E", fontSize: 12 }}>
                <th style={{ padding: "10px 14px", borderRadius: "12px 0 0 12px" }}>{t("Account & Deal", "客户与商机")}</th>
                <th style={{ padding: "10px 14px" }}>{t("Stage", "阶段进度")}</th>
                <th style={{ padding: "10px 14px" }}>{t("Amount", "金额")}</th>
                <th style={{ padding: "10px 14px" }}>{t("Next Step", "下一步")}</th>
                <th style={{ padding: "10px 14px", borderRadius: "0 12px 12px 0", textAlign: "right" }}>{t("Actions", "快捷操作")}</th>
              </tr></thead>
              {filteredOpps.map((o) => {
                  const idx = posOpp(o.stage);
                  const pct = Math.round(((idx + 1) / OPP_STAGE_ORDER.length) * 100);
                  return (
                    <tbody key={o.id}>
                      <tr style={{ borderBottom: "1px solid #F1F2F4", fontSize: 13 }}>
                        <td style={{ padding: "12px 14px", fontWeight: 500 }}>
                          {accName.get(o.accountId) ?? `#${o.accountId}`} · <span style={{ color: "#6F767E", fontWeight: 400 }}>{o.title}</span>
                          {o.waitingOn && o.waitingOn !== "none" && WAITING_ON_META[o.waitingOn as WaitingOn] && (
                            <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 999, background: o.waitingOn === "me" ? "#FDECEC" : "#EEF2FF", color: WAITING_ON_META[o.waitingOn as WaitingOn].color }}>
                              {WAITING_ON_META[o.waitingOn as WaitingOn].zh}{o.waitingWho ? `·${o.waitingWho}` : ""}
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "12px 14px", minWidth: 150 }}>
                          <span style={{ fontSize: 11, padding: "2px 9px", borderRadius: 999, background: "#F5F6F8", fontWeight: 500 }}>{oppStageLabel(o.stage, locale)} {idx + 1}/{OPP_STAGE_ORDER.length}</span>
                          <div style={{ height: 3, borderRadius: 999, background: "#EEF0F3", marginTop: 6, width: 120 }}><div style={{ height: "100%", width: `${pct}%`, background: "#1F2128", borderRadius: 999 }} /></div>
                        </td>
                        <td className="font-dot" style={{ padding: "12px 14px" }}>{formatAmount(o.amountCny, o.currency)}</td>
                        <td style={{ padding: "12px 14px", color: "#6F767E", fontSize: 12 }}>{o.nextAction ?? o.nextActionDue ?? "—"}</td>
                        <td style={{ padding: "12px 14px", textAlign: "right", whiteSpace: "nowrap" }}>
                          <button className="nicon" title={t("Previous stage", "回退上一步")} onClick={() => stepOpp(o, -1)}>◀</button>
                          <button className="nicon" title={t("Next stage", "推进下一步")} onClick={() => stepOpp(o, 1)}>▶</button>
                          <button className="nbtn" style={{ padding: "4px 10px", marginLeft: 4 }} onClick={() => {
                            if (editingOppId === o.id) { setEditingOppId(null); return; }
                            setEditingOppId(o.id); setOppStage(o.stage); setOppAmt(o.amountCny ? String(o.amountCny) : ""); setOppNext(o.nextAction ?? ""); setOppDue(o.nextActionDue ?? ""); setOppNote("");
                          }}>✎ {t("Edit / Log", "编辑/跟进")}</button>
                          <button className="nbtn" style={{ padding: "4px 8px", marginLeft: 4, color: "#4B57E8", background: "#EEF0FD", borderColor: "#D8DDFB" }} title={t("Ask AI", "问 AI 助手")} onClick={() => onOpenAi(t(`Review "${accName.get(o.accountId) ?? ""}" deal "${o.title}" and draft next step.`, `查看客户「${accName.get(o.accountId) ?? ""}」与商机「${o.title}」最新记录，并起草跟进`))}>✦</button>
                        </td>
                      </tr>
                      {lostTargetId === o.id && (
                        <tr style={{ background: "#FDECEC", borderBottom: "1px solid #F1F2F4" }}>
                          <td colSpan={5} style={{ padding: "8px 14px" }}>
                            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                              <span style={{ fontSize: 12, fontWeight: 600, color: "#D64545" }}>{t("Lost reason:", "标记输单：")}</span>
                              <input className="ninput" style={{ flex: 1, minWidth: 200, background: "#FFFFFF" }} placeholder={t("Reason (required)…", "请输入输单原因（必填）…")} value={lostReason} onChange={(e) => setLostReason(e.target.value)} />
                              <button className="nbtn nbtn-accent" disabled={!lostReason.trim() || moveOpp.isPending} onClick={() => moveOpp.mutate({ id: o.id, patch: { stage: "lost", lostReason: lostReason.trim() } })}>{t("Confirm Lost", "确认输单")}</button>
                              <button className="nbtn" onClick={() => setLostTargetId(null)}>{t("Cancel", "取消")}</button>
                            </div>
                          </td>
                        </tr>
                      )}
                      {editingOppId === o.id && (
                        <tr key={`edit-${o.id}`} style={{ background: "#F9FAFB", borderBottom: "1px solid #F1F2F4" }}>
                          <td colSpan={5} style={{ padding: "10px 14px" }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                                <select className="nselect" value={oppStage} onChange={(e) => setOppStage(e.target.value)} style={{ width: 140 }}>
                                  {OPP_STAGE_ORDER.map((s) => <option key={s} value={s}>{oppStageLabel(s, locale)}</option>)}
                                </select>
                                <input className="ninput" type="number" placeholder={t("Amount (CNY)", "金额(元)")} value={oppAmt} onChange={(e) => setOppAmt(e.target.value)} style={{ width: 115 }} />
                                <input className="ninput" placeholder={t("Next action…", "下一步行动…")} value={oppNext} onChange={(e) => setOppNext(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
                                <input className="ninput" type="date" value={oppDue} onChange={(e) => setOppDue(e.target.value)} style={{ width: 140 }} />
                                <button className="nbtn nbtn-accent" disabled={moveOpp.isPending} onClick={() => {
                                  if (oppStage === "lost") { setLostTargetId(o.id); setLostReason(""); return; }
                                  moveOpp.mutate({ id: o.id, patch: { stage: oppStage as (typeof OPP_STAGE_ORDER)[number], amountCny: oppAmt ? Number(oppAmt) : null, nextAction: oppNext.trim() || null, nextActionDue: oppDue || null } });
                                }}>{t("Save", "保存商机")}</button>
                              </div>
                              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                                <input className="ninput" placeholder={t("Log a quick follow-up note…", "快速记录一条沟通跟进…")} value={oppNote} onChange={(e) => setOppNote(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
                                <button className="nbtn" disabled={!oppNote.trim() || logActivity.isPending} onClick={() => logActivity.mutate({ subjectType: "opportunity", subjectId: o.id, kind: "other", summary: oppNote.trim(), nextActionAt: oppDue || null })}>{t("Log Note", "记跟进")}</button>
                                <button className="nbtn" onClick={() => setEditingOppId(null)}>{t("Close", "收起")}</button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  );
                })}
            </table>
          </div>
        )}

        {activeTab === "investors" && (
          <div>
            <div className="wb-pill-scroll" style={{ marginBottom: 10 }}>
              {[
                { key: "active", label: `${t("All Active", "全部活跃")} (${activeInvCount})` },
                { key: "closing", label: `${t("Closing", "交割")} (${sortedInvestors.filter((i) => i.stage === "closing").length})` },
                { key: "ts", label: `TS (${sortedInvestors.filter((i) => i.stage === "ts").length})` },
                { key: "dd", label: `${t("DD", "尽调")} (${sortedInvestors.filter((i) => i.stage === "dd").length})` },
                { key: "pitched", label: `${t("Pitched", "路演")} (${sortedInvestors.filter((i) => i.stage === "pitched").length})` },
                { key: "deck", label: `${t("Deck Sent", "已发BP")} (${sortedInvestors.filter((i) => i.stage === "deck").length})` },
                { key: "contacted", label: `${t("Contacted", "初步接触")} (${sortedInvestors.filter((i) => i.stage === "contacted").length})` },
                { key: "funded", label: `${t("Funded", "已投资")} (${sortedInvestors.filter((i) => i.stage === "funded").length})` },
                { key: "all", label: `${t("All Pool", "全部库容")} (${sortedInvestors.length})` },
              ].map((p) => (
                <button key={p.key} style={subPill(invFilter === p.key)} onClick={() => { setInvFilter(p.key); setShowAllInv(false); }}>{p.label}</button>
              ))}
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead><tr style={{ background: "#F5F6F8", color: "#6F767E", fontSize: 12 }}>
                <th style={{ padding: "10px 14px", borderRadius: "12px 0 0 12px" }}>{t("Firm / Investor", "机构 / 投资人")}</th>
                <th style={{ padding: "10px 14px" }}>{t("Stage", "阶段")}</th>
                <th style={{ padding: "10px 14px" }}>{t("Round", "轮次")}</th>
                <th style={{ padding: "10px 14px" }}>{t("Last Contact", "最近沟通")}</th>
                <th style={{ padding: "10px 14px", borderRadius: "0 12px 12px 0", textAlign: "right" }}>{t("Actions", "操作")}</th>
              </tr></thead>
              {shownInv.map((i) => (
                  <tbody key={i.id}>
                    <tr style={{ borderBottom: "1px solid #F1F2F4", fontSize: 13 }}>
                      <td style={{ padding: "12px 14px", fontWeight: 500 }}>{i.name}</td>
                      <td style={{ padding: "12px 14px" }}>
                        <select
                          className="nselect"
                          value={i.stage}
                          onChange={(e) => updateInv.mutate({ id: i.id, patch: { stage: e.target.value as (typeof CMD_INVESTOR_STAGES)[number] } })}
                          style={{ padding: "3px 8px", fontSize: 12, width: 124, background: i.stage === "ts" || i.stage === "dd" || i.stage === "closing" ? "#1F2128" : "#F5F6F8", color: i.stage === "ts" || i.stage === "dd" || i.stage === "closing" ? "#FFFFFF" : "#1F2128" }}
                        >
                          {[...STAGE_FLOW.investor.stages, ...STAGE_FLOW.investor.terminal].map((st) => (
                            <option key={st} value={st} style={{ background: "#FFFFFF", color: "#1F2128" }}>{relStageLabel("investor", st, locale)}</option>
                          ))}
                        </select>
                      </td>
                      <td style={{ padding: "12px 14px", color: "#6F767E" }}>{i.round ?? "—"}</td>
                      <td className="font-dot" style={{ padding: "12px 14px", color: "#6F767E", fontWeight: 400 }}>{i.lastContactAt ?? "—"}</td>
                      <td style={{ padding: "12px 14px", textAlign: "right", whiteSpace: "nowrap" }}>
                        <button className="nbtn" style={{ padding: "4px 10px", marginRight: 4 }} onClick={() => {
                          setFollowupTitle(""); setFollowupNote("");
                          setFollowupTarget(followupTarget?.type === "investor" && followupTarget.id === i.id ? null : { type: "investor", id: i.id, name: i.name });
                        }}>✎ {t("Log", "记跟进")}</button>
                        <button className="nbtn" style={{ padding: "4px 8px", color: "#4B57E8", background: "#EEF0FD", borderColor: "#D8DDFB" }} title={t("Ask AI", "问 AI 助手")} onClick={() => onOpenAi(t(`Check investor "${i.name}" (id=${i.id}) dossier and log a follow-up.`, `查投资人「${i.name}」(id=${i.id}) 档案并记一次跟进`))}>✦</button>
                      </td>
                    </tr>
                    {followupTarget?.type === "investor" && followupTarget.id === i.id && (
                      <tr style={{ background: "#F9FAFB", borderBottom: "1px solid #F1F2F4" }}>
                        <td colSpan={5} style={{ padding: "8px 14px" }}>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                            <input className="ninput" placeholder={t("Follow-up title (e.g. Sent deck / Partner call)", "跟进标题（如：发新 Deck / 约 Partner 电话）")} value={followupTitle} onChange={(e) => setFollowupTitle(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
                            <input className="ninput" placeholder={t("Notes (optional)", "补充备注（可选）")} value={followupNote} onChange={(e) => setFollowupNote(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
                            <button className="nbtn nbtn-accent" disabled={!followupTitle.trim() || createFollowup.isPending} onClick={() => createFollowup.mutate({ entityType: "investor", entityId: i.id, title: followupTitle.trim(), followDate: todayStr(), note: followupNote.trim() || null })}>{t("Save", "保存跟进")}</button>
                            <button className="nbtn" onClick={() => setFollowupTarget(null)}>{t("Cancel", "取消")}</button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                ))}
            </table>
            {!showAllInv && filteredInv.length > 20 && (
              <div style={{ marginTop: 10, textAlign: "center" }}>
                <button className="nbtn" onClick={() => setShowAllInv(true)}>{t(`Show all (${filteredInv.length - 20} more)`, `展开全部 (${filteredInv.length - 20} 条更多)`)}</button>
              </div>
            )}
          </div>
        )}
        {activeTab === "suppliers" && (
          <div>
            <div className="wb-pill-scroll" style={{ marginBottom: 10 }}>
              <button style={subPill(supStageFilter === "active")} onClick={() => { setSupStageFilter("active"); setShowAllSup(false); }}>{t("Active", "活跃推进中")} ({activeSupCount})</button>
              <button style={subPill(supStageFilter === "all")} onClick={() => { setSupStageFilter("all"); setShowAllSup(false); }}>{t("All", "全部")} ({sortedSuppliers.length})</button>
              {[...supplierFlow.stages, ...supplierFlow.terminal].map((st) => {
                const cnt = sortedSuppliers.filter((s) => s.stage === st).length;
                return cnt > 0 ? <button key={st} style={subPill(supStageFilter === st)} onClick={() => { setSupStageFilter(st); setShowAllSup(false); }}>{relStageLabel("supplier", st, locale)} ({cnt})</button> : null;
              })}
              <select className="nselect" value={supCatFilter} onChange={(e) => { setSupCatFilter(e.target.value); setShowAllSup(false); }} style={{ marginLeft: "auto", width: 150, borderRadius: 999, padding: "4px 10px", fontSize: 12, flex: "none" }}>
                <option value="all">{t("All Categories", "全部类别")}</option>
                {supCategories.map((c) => <option key={c} value={c}>{supCatLabel(c, locale)}</option>)}
              </select>
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead><tr style={{ background: "#F5F6F8", color: "#6F767E", fontSize: 12 }}>
                <th style={{ padding: "10px 14px", borderRadius: "12px 0 0 12px" }}>{t("Supplier", "供应商")}</th>
                <th style={{ padding: "10px 14px" }}>{t("Category", "类别")}</th>
                <th style={{ padding: "10px 14px" }}>{t("Stage", "合同阶段")}</th>
                <th style={{ padding: "10px 14px" }}>{t("Amount", "金额")}</th>
                <th style={{ padding: "10px 14px", borderRadius: "0 12px 12px 0", textAlign: "right" }}>{t("Actions", "阶段与状态操作")}</th>
              </tr></thead>
              {shownSup.map((s) => {
                  const idx = supplierFlow.stages.indexOf(s.stage);
                  const arch = isArchivedStage("supplier", s.stage);
                  return (
                    <tbody key={s.id}>
                      <tr style={{ borderBottom: "1px solid #F1F2F4", fontSize: 13, opacity: arch ? 0.55 : 1 }}>
                        <td style={{ padding: "12px 14px", fontWeight: 500 }}>
                          {s.name}
                          {s.waitingOn && s.waitingOn !== "none" && WAITING_ON_META[s.waitingOn as WaitingOn] && (
                            <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 999, background: s.waitingOn === "me" ? "#FDECEC" : "#EEF2FF", color: WAITING_ON_META[s.waitingOn as WaitingOn].color }}>
                              {WAITING_ON_META[s.waitingOn as WaitingOn].zh}{s.waitingWho ? `·${s.waitingWho}` : ""}
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "12px 14px", color: "#6F767E", fontSize: 12 }}>{s.category ? supCatLabel(s.category, locale) : "—"}</td>
                        <td style={{ padding: "12px 14px" }}>
                          <span style={{ fontSize: 11, padding: "2px 9px", borderRadius: 999, background: s.stage === "terminated" ? "#FDECEC" : s.stage === "completed" ? "#E7F7EF" : "#F5F6F8", color: s.stage === "terminated" ? "#D64545" : s.stage === "completed" ? "#138A53" : "#1F2128" }}>{relStageLabel("supplier", s.stage, locale)}</span>
                        </td>
                        <td className="font-dot" style={{ padding: "12px 14px" }}>{formatAmount(s.amountCny, s.currency)}</td>
                        <td style={{ padding: "12px 14px", textAlign: "right", whiteSpace: "nowrap" }}>
                          {!arch && idx > 0 && <button className="nicon" title={t("Previous stage", "回退")} onClick={() => stepSup(s, -1)}>◀</button>}
                          {!arch && idx >= 0 && idx < supplierFlow.stages.length - 1 && <button className="nicon" title={t("Next stage", "推进")} onClick={() => stepSup(s, 1)}>▶</button>}
                          {!arch && <><button className="nicon" title={t("Complete", "合同结束")} onClick={() => setRelStage.mutate({ type: "supplier", id: s.id, stage: "completed" })}>✓</button><button className="nicon nicon-danger" title={t("Terminate", "终止")} onClick={() => setRelStage.mutate({ type: "supplier", id: s.id, stage: "terminated" })}>✕</button></>}
                          {arch && <button className="nicon" title={t("Restore", "恢复")} onClick={() => setRelStage.mutate({ type: "supplier", id: s.id, stage: "executing" })}>↩</button>}
                          <button className="nbtn" style={{ padding: "4px 9px", marginLeft: 4 }} onClick={() => {
                            setFollowupTitle(""); setFollowupNote("");
                            setFollowupTarget(followupTarget?.type === "supplier" && followupTarget.id === s.id ? null : { type: "supplier", id: s.id, name: s.name });
                          }}>✎ {t("Log", "跟进")}</button>
                        </td>
                      </tr>
                      {followupTarget?.type === "supplier" && followupTarget.id === s.id && (
                        <tr style={{ background: "#F9FAFB", borderBottom: "1px solid #F1F2F4" }}>
                          <td colSpan={5} style={{ padding: "8px 14px" }}>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                              <input className="ninput" placeholder={t("Follow-up title (e.g. Quote received / Sample shipped)", "跟进标题（如：收到报价单 / 样品寄出）")} value={followupTitle} onChange={(e) => setFollowupTitle(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
                              <input className="ninput" placeholder={t("Notes (optional)", "备注（可选）")} value={followupNote} onChange={(e) => setFollowupNote(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
                              <button className="nbtn nbtn-accent" disabled={!followupTitle.trim() || createFollowup.isPending} onClick={() => createFollowup.mutate({ entityType: "supplier", entityId: s.id, title: followupTitle.trim(), followDate: todayStr(), note: followupNote.trim() || null })}>{t("Save", "保存跟进")}</button>
                              <button className="nbtn" onClick={() => setFollowupTarget(null)}>{t("Cancel", "取消")}</button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  );
                })}
            </table>
            {!showAllSup && filteredSup.length > 20 && (
              <div style={{ marginTop: 10, textAlign: "center" }}>
                <button className="nbtn" onClick={() => setShowAllSup(true)}>{t(`Show all (${filteredSup.length - 20} more)`, `展开全部 (${filteredSup.length - 20} 条更多)`)}</button>
              </div>
            )}
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              <input className="ninput" placeholder={t("Quick add supplier name…", "快速新增供应商名称…")} value={newSupName} onChange={(e) => setNewSupName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && newSupName.trim()) createSup.mutate({ type: "supplier", name: newSupName.trim() }); }} style={{ width: "min(240px, 100%)" }} />
              <button className="nbtn nbtn-accent" disabled={createSup.isPending || !newSupName.trim()} onClick={() => newSupName.trim() && createSup.mutate({ type: "supplier", name: newSupName.trim() })}>＋ {t("Add Supplier", "新增供应商")}</button>
            </div>
          </div>
        )}

        {activeTab === "followups" && (
          <div>
            <div className="wb-pill-scroll" style={{ marginBottom: 10 }}>
              {[
                { key: "all", label: `${t("All", "全部")} (${recentFollowups?.length ?? 0})` },
                { key: "account", label: t("Accounts", "客户") },
                { key: "supplier", label: t("Suppliers", "供应商") },
                { key: "investor", label: t("Investors", "投资人") },
                { key: "contact", label: t("Contacts", "人脉") },
              ].map((p) => (
                <button key={p.key} style={subPill(followupFilter === p.key)} onClick={() => setFollowupFilter(p.key)}>{p.label}</button>
              ))}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {filteredFollowups.map((f) => {
                const meta = FOLLOWUP_META[f.entityType] ?? FOLLOWUP_META.contact;
                return (
                  <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderBottom: "1px solid #F1F2F4", fontSize: 13, flexWrap: "wrap" }}>
                    <span className="font-dot" style={{ color: "#6F767E", fontWeight: 400, width: 88, flex: "none" }}>{f.followDate}</span>
                    <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: meta.bg, color: meta.fg, fontWeight: 500, flex: "none" }}>{isEn ? meta.en : meta.zh}</span>
                    <span style={{ fontWeight: 600, color: "#1F2128", flex: "none" }}>{f.entityName}</span>
                    <span style={{ color: "#6F767E", flex: 1, minWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.title}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === "alerts" && <OverviewAlertsTab isAdmin={isAdmin} search={search} onOpenAi={onOpenAi} />}
      </div>
    </div>
  );
}
