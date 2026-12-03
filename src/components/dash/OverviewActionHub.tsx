import { useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { todayStr } from "@/lib/dates";
import { OverviewAlertsTab } from "./OverviewAlertsTab";
import { MOLECULE_META, SUB_TRACK_LABEL, TRACK_META, normalizeTrack, type MoleculeKey } from "@contracts/dash";
import { COMPLIANCE_STAGE_META, formatAmount, normalizeComplianceStage } from "@contracts/crm";

export type ActionHubTab = "alerts" | "projects" | "waiting";

const RFQ_META: Record<string, { zh: string; color: string; bg: string }> = {
  asking: { zh: "询价中", color: "#B56A00", bg: "#FEF4E6" },
  comparing: { zh: "比价中", color: "#4B57E8", bg: "#EEF2FF" },
  chosen: { zh: "已定标", color: "#138A53", bg: "#E7F7EF" },
  dropped: { zh: "已淘汰", color: "#8B919A", bg: "#F1F2F4" },
};

/** 首页第 3 排核心工作区：待处理预警（默认展开） / 在推项目与比价 / 卡在我方与等对方 */
export function OverviewActionHub({
  isAdmin,
  activeTab,
  onTabChange,
  onOpenAi,
}: {
  isAdmin: boolean;
  activeTab: ActionHubTab;
  onTabChange: (t: ActionHubTab) => void;
  onOpenAi: (prompt: string) => void;
}) {
  const [search, setSearch] = useState("");
  const utils = trpc.useUtils();
  const { data: briefing } = trpc.ai.briefing.useQuery(undefined, { staleTime: 60_000 });
  const toggleTask = trpc.task.toggle.useMutation({
    onSuccess: () => {
      void utils.ai.briefing.invalidate();
      void utils.task.listWeek.invalidate();
    },
  });

  const alertCount =
    (briefing?.overdueTasks.length ?? 0) +
    (briefing?.staleOpportunities.length ?? 0) +
    (briefing?.staleSuppliers?.length ?? 0) +
    (briefing?.pendingPayments?.length ?? 0) +
    (briefing?.upcomingCompliance?.length ?? 0) +
    (briefing?.overdueMaterials?.length ?? 0) +
    (briefing?.staleDocs?.length ?? 0) +
    (briefing?.pendingSamples.length ?? 0) +
    (briefing?.openRisks.length ?? 0);

  const workTasks = briefing?.activeWorkTasks ?? [];
  const rfqs = briefing?.activeRfqs ?? [];
  const comps = briefing?.complianceProgress ?? [];
  const activeSamples = briefing?.activeSamples ?? [];
  const projectsCount = workTasks.length + comps.length + activeSamples.length;

  const waitingMe = briefing?.waitingOnMe ?? [];
  const waitingThem = briefing?.waitingOnOthers ?? [];
  const waitingCount = waitingMe.length + waitingThem.length;

  const q = search.trim().toLowerCase();
  const pill = (on: boolean, danger?: boolean): React.CSSProperties => ({
    padding: "6px 13px",
    borderRadius: 999,
    border: "none",
    fontSize: 12.5,
    fontWeight: on || danger ? 600 : 500,
    cursor: "pointer",
    whiteSpace: "nowrap",
    background: on ? "#1F2128" : danger ? "#FDECEC" : "#F5F6F8",
    color: on ? "#FFFFFF" : danger ? "#D64545" : "#4B5563",
  });

  const match = (s: string) => !q || s.toLowerCase().includes(q);
  const fTasks = workTasks.filter((t) => match(`${t.title} ${t.molecule ?? ""} ${t.partnerName ?? ""}`));
  const fRfqs = rfqs.filter((r) => match(`${r.supplierName} ${r.item} ${r.memo ?? ""}`));
  const fComps = comps.filter((c) => match(`${c.title} ${c.molecule ?? ""} ${c.counterparty ?? ""}`));
  const fSamples = activeSamples.filter((s) => match(`${s.title} ${s.tracking ?? ""} ${s.molecule ?? ""}`));

  return (
    <div className="ncard wb-card-pad" style={{ gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128", marginRight: 4 }}>今日行动中心</span>
          <button style={pill(activeTab === "alerts", alertCount > 0)} onClick={() => onTabChange("alerts")}>
            待处理预警 ({alertCount})
          </button>
          <button style={pill(activeTab === "projects")} onClick={() => onTabChange("projects")}>
            在推项目与比价 ({projectsCount})
          </button>
          <button style={pill(activeTab === "waiting")} onClick={() => onTabChange("waiting")}>
            卡在我方 / 等对方 ({waitingCount})
          </button>
        </div>
        <input
          className="ninput"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜项目 / 分子 / 合作方 / 合同…"
          style={{ width: "min(230px, 100%)", borderRadius: 999, padding: "6px 14px", fontSize: 12.5 }}
        />
      </div>

      {activeTab === "alerts" && (
        <OverviewAlertsTab isAdmin={isAdmin} search={search} onOpenAi={onOpenAi} />
      )}

      {activeTab === "projects" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 14 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12.5, fontWeight: 600, color: "#1F2128" }}>
              <span>研发 / 物流在推任务 ({fTasks.length})</span>
              <span style={{ fontSize: 11, color: "#6F767E", fontWeight: 400 }}>点击勾选直接完成</span>
            </div>
            {fTasks.length === 0 ? (
              <div style={{ fontSize: 12, color: "#8B919A", padding: 10, borderRadius: 10, background: "#F8F9FB" }}>暂无匹配在推任务</div>
            ) : fTasks.map((t) => {
              const tk = TRACK_META[normalizeTrack(t.track)];
              return (
                <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", padding: "8px 10px", borderRadius: 10, background: "#F8F9FB", fontSize: 12 }}>
                  <input type="checkbox" checked={false} onChange={() => toggleTask.mutate({ id: t.id, done: true, day: todayStr() })} />
                  {t.molecule && MOLECULE_META[t.molecule as MoleculeKey] && (
                    <span style={{ fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 999, background: MOLECULE_META[t.molecule as MoleculeKey].bg, color: MOLECULE_META[t.molecule as MoleculeKey].color }}>{t.molecule}</span>
                  )}
                  <span style={{ flex: 1, minWidth: 140, fontWeight: 500, color: "#1F2128" }}>{t.title}</span>
                  {t.partnerName && <span style={{ fontSize: 10.5, padding: "1px 6px", borderRadius: 999, background: "#FEF4E6", color: "#B56A00", fontWeight: 500 }}>{t.partnerName}</span>}
                  {t.subTrack && SUB_TRACK_LABEL[t.subTrack] && <span style={{ fontSize: 10.5, color: "#6F767E" }}>{SUB_TRACK_LABEL[t.subTrack].zh}</span>}
                  <span style={{ fontSize: 10.5, color: tk.color, fontWeight: 600 }}>{t.dueDate ?? tk.label}</span>
                  {t.link && <a href={t.link} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: "#4B57E8", textDecoration: "none" }}>云盘 ↗</a>}
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12.5, fontWeight: 600, color: "#1F2128" }}>
              <span>询价比价总览 ({fRfqs.length})</span>
              <Link to="/crm?mod=procurement&sub=rfqsTable" style={{ fontSize: 11.5, color: "#4B57E8", textDecoration: "none" }}>比价总表 ↗</Link>
            </div>
            {fRfqs.length === 0 ? (
              <div style={{ fontSize: 12, color: "#8B919A", padding: 10, borderRadius: 10, background: "#F8F9FB" }}>暂无询价比价记录</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {fRfqs.map((r) => {
                  const rm = RFQ_META[r.status] ?? RFQ_META.asking;
                  return (
                    <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "7px 10px", borderRadius: 10, background: "#F8F9FB", fontSize: 12 }}>
                      <span style={{ fontWeight: 600, color: "#1F2128" }}>{r.supplierName}</span>
                      <span style={{ flex: 1, minWidth: 120, color: "#4B5563" }}>{r.item}</span>
                      <span style={{ fontWeight: 700, color: r.priceCny ? "#1F2128" : "#8B919A" }}>{r.priceCny ? formatAmount(r.priceCny, r.currency) : "待报价"}</span>
                      <span style={{ fontSize: 10.5, padding: "1px 7px", borderRadius: 999, background: rm.bg, color: rm.color, fontWeight: 600 }}>{rm.zh}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {(fComps.length > 0 || fSamples.length > 0) && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: "#1F2128" }}>法规申报 & 在途物流</div>
                {fComps.map((c) => {
                  const st = COMPLIANCE_STAGE_META[normalizeComplianceStage(c.stage)];
                  return (
                    <Link key={`cp-${c.id}`} to="/crm?mod=compliance" style={{ textDecoration: "none", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "7px 10px", borderRadius: 10, background: "#F3EEFF", fontSize: 12, color: "#1F2128" }}>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: st.color }}>{st.short}</span>
                      <span style={{ fontWeight: 600 }}>{c.title}</span>
                      {c.currentStepTitle && <span style={{ fontSize: 11, color: "#4B5563" }}>· {c.currentStepTitle}</span>}
                    </Link>
                  );
                })}
                {fSamples.map((s) => (
                  <Link key={`sp-${s.id}`} to="/crm?mod=business&sub=samples" style={{ textDecoration: "none", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "7px 10px", borderRadius: 10, background: "#E6F7F5", fontSize: 12, color: "#1F2128" }}>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: "#0D9488" }}>在途</span>
                    <span style={{ fontWeight: 500, flex: 1 }}>{s.title}</span>
                    {s.tracking && <span style={{ fontSize: 11, fontWeight: 600, color: "#0284C7" }}>{s.tracking}</span>}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "waiting" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 14 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "#D64545" }}>卡在我方 · 需拍板/回签 ({waitingMe.length})</div>
            {waitingMe.length === 0 ? (
              <div style={{ fontSize: 12, color: "#8B919A", padding: 10, borderRadius: 10, background: "#F8F9FB" }}>当前无卡在我方事项</div>
            ) : waitingMe.map((w, i) => (
              <div key={`wm-${i}`} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 10, background: "#FDECEC", fontSize: 12.5 }}>
                <span style={{ flex: 1, fontWeight: 500, color: "#1F2128" }}>{w.title}{w.subtitle ? ` · ${w.subtitle}` : ""}</span>
                {w.since && <span style={{ fontSize: 11, color: "#D64545" }}>自 {w.since}</span>}
                <button className="nbtn" style={{ fontSize: 11, padding: "2px 7px", background: "#fff", color: "#4B57E8" }} onClick={() => onOpenAi(`帮我处理卡在我方的事项：${w.title}`)}>✦</button>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: "#B56A00" }}>等对方回复 · 需跟进催办 ({waitingThem.length})</div>
            {waitingThem.length === 0 ? (
              <div style={{ fontSize: 12, color: "#8B919A", padding: 10, borderRadius: 10, background: "#F8F9FB" }}>当前无等外部回复事项</div>
            ) : waitingThem.map((w, i) => (
              <div key={`wt-${i}`} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 10, background: "#FEF4E6", fontSize: 12.5 }}>
                <span style={{ flex: 1, fontWeight: 500, color: "#1F2128" }}>{w.title}{w.subtitle ? ` · ${w.subtitle}` : ""}</span>
                {w.waitingWho && <span style={{ fontSize: 11, color: "#B56A00", fontWeight: 600 }}>{w.waitingWho}</span>}
                {w.since && <span style={{ fontSize: 11, color: "#6F767E" }}>{w.since}</span>}
                <button className="nbtn" style={{ fontSize: 11, padding: "2px 7px", background: "#fff", color: "#4B57E8" }} onClick={() => onOpenAi(`帮我起草一封给「${w.waitingWho ?? w.title}」的礼貌跟进催办邮件`)}>✦</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
