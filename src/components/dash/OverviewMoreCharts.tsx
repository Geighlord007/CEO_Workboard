import { useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { relStageLabel, supCatLabel, useLocale } from "@/hooks/useLocale";
import { MOLECULE_META, TRACK_META, type MoleculeKey, type TrackKey } from "@contracts/dash";
import { COMPLIANCE_STAGE_META, normalizeComplianceStage } from "@contracts/crm";
import { MoleculeDrawer, type MoleculeTab, type MoleculeTarget } from "./MoleculeDrawer";

const SUP_EXTRA_LABELS: Record<string, { zh: string; en: string }> = {
  pilot: { zh: "中试 Pilot", en: "Pilot Plant" },
  instrument_cro: { zh: "仪器 / CRO", en: "Instrument / CRO" },
  wetlab: { zh: "湿实验", en: "Wetlab" },
};

/** Row 3 左图：供应链结构与合同推进（45 家真实供应商，支持按类别/按阶段切换） */
export function SupplierMixChartCard() {
  const { locale, isEn, t } = useLocale();
  const { data: briefing } = trpc.ai.briefing.useQuery(undefined, { staleTime: 60_000 });
  const [mode, setMode] = useState<"cat" | "stage">("cat");

  const charts = briefing?.charts;
  const total = charts?.supplierTotal ?? 0;
  const active = charts?.supplierActive ?? 0;
  const rows =
    mode === "cat"
      ? (charts?.supplierByCategory ?? []).map((r) => ({
          key: r.key,
          label: SUP_EXTRA_LABELS[r.key] ? (isEn ? SUP_EXTRA_LABELS[r.key].en : SUP_EXTRA_LABELS[r.key].zh) : supCatLabel(r.key, locale),
          count: r.count,
          sub: t(`${r.activeCount} active`, `${r.activeCount} 活跃`),
          ratio: total > 0 ? r.count / total : 0,
        }))
      : (charts?.supplierByStage ?? []).slice(0, 6).map((r) => ({
          key: r.key,
          label: relStageLabel("supplier", r.key, locale),
          count: r.count,
          sub: `${total > 0 ? Math.round((r.count / total) * 100) : 0}%`,
          ratio: total > 0 ? r.count / total : 0,
        }));
  const maxC = Math.max(1, ...rows.map((r) => r.count));

  const pill = (on: boolean): React.CSSProperties => ({
    padding: "3px 10px", borderRadius: 999, border: "none", fontSize: 11.5, fontWeight: 500, cursor: "pointer",
    background: on ? "#1F2128" : "#F5F6F8", color: on ? "#FFFFFF" : "#6F767E",
  });

  return (
    <div className="ncard wb-card-pad" style={{ justifyContent: "space-between", height: "100%", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Supply Chain Mix", "供应链结构与推进")}</span>
          <span style={{ fontSize: 12, color: "#6F767E", marginLeft: 8 }}>{t(`${active} active / ${total}`, `活跃 ${active} / 总库 ${total}`)}</span>
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          <button style={pill(mode === "cat")} onClick={() => setMode("cat")}>{t("Category", "按类别")}</button>
          <button style={pill(mode === "stage")} onClick={() => setMode("stage")}>{t("Stage", "按阶段")}</button>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
        {rows.map((r, i) => (
          <Link
            key={r.key}
            to={mode === "cat" ? `/crm?mod=procurement&cat=${encodeURIComponent(r.key)}` : `/crm?mod=procurement&stage=${encodeURIComponent(r.key)}`}
            title={`点击查看「${r.label}」供应商明细`}
            style={{ display: "flex", flexDirection: "column", gap: 5, textDecoration: "none" }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12.5 }}>
              <span style={{ fontWeight: 500, color: "#1F2128" }}>{r.label}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 11.5, color: "#6F767E" }}>{r.sub}</span>
                <span className="font-dot" style={{ fontSize: 13.5, color: "#1F2128", minWidth: 24, textAlign: "right" }}>{r.count}</span>
              </span>
            </div>
            <div style={{ height: 8, borderRadius: 999, background: "#F1F2F4", overflow: "hidden" }}>
              <div style={{
                width: `${Math.max(6, Math.round((r.count / maxC) * 100))}%`,
                height: "100%", borderRadius: 999,
                background: i === 0 ? "#1F2128" : i === 1 ? "#4B57E8" : i === 2 ? "#7C8492" : "#B4BAC4",
                transition: "width 0.25s ease",
              }} />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

/** Row 3 右图：全站预警与健康度分布（8 类预警可视化胶囊柱图，点击跳下方明细处理） */
export function AlertHealthChartCard({ onJumpAlerts }: { onJumpAlerts: () => void }) {
  const { t } = useLocale();
  const { data: briefing } = trpc.ai.briefing.useQuery(undefined, { staleTime: 60_000 });

  const bars = [
    { key: "opp", label: t("Stale Deals", "停滞商机"), count: briefing?.staleOpportunities.length ?? 0, color: "#1F2128" },
    { key: "sup", label: t("Suppliers", "待跟进供应商"), count: briefing?.staleSuppliers?.length ?? 0, color: "#4B57E8" },
    { key: "task", label: t("Overdue Tasks", "逾期任务"), count: briefing?.overdueTasks.length ?? 0, color: "#D64545" },
    { key: "pay", label: t("Payments", "待核销付款"), count: briefing?.pendingPayments?.length ?? 0, color: "#B56A00" },
    { key: "comp", label: t("Regulatory", "法规申报"), count: briefing?.upcomingCompliance?.length ?? 0, color: "#7C3AED" },
    { key: "doc", label: t("Contracts", "待签协议"), count: briefing?.staleDocs?.length ?? 0, color: "#0284C7" },
    { key: "sample", label: t("Samples", "待回访样品"), count: briefing?.pendingSamples.length ?? 0, color: "#0D9488" },
    { key: "risk", label: t("Open Risks", "红灯风险"), count: briefing?.openRisks.length ?? 0, color: "#E11D48" },
  ];
  const total = bars.reduce((s, b) => s + b.count, 0);
  const maxC = Math.max(4, ...bars.map((b) => b.count));

  return (
    <div className="ncard wb-card-pad" style={{ justifyContent: "space-between", height: "100%", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Workspace Health & Alerts", "全站预警结构分布")}</span>
          <span style={{ fontSize: 12, color: "#6F767E", marginLeft: 8 }}>{t("8 categories", "8 类风险监测")}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Link to="/crm?mod=compliance" style={{ fontSize: 11.5, color: "#4B57E8", textDecoration: "none", padding: "3px 9px", borderRadius: 999, background: "#EEF2FF" }}>
            {t("Regulatory ↗", "法规申报 ↗")}
          </Link>
          <button
            onClick={onJumpAlerts}
            style={{ fontSize: 12, fontWeight: 600, padding: "4px 10px", borderRadius: 999, border: "none", cursor: "pointer", background: total > 0 ? "#FDECEC" : "#E7F7EF", color: total > 0 ? "#D64545" : "#138A53" }}
          >
            {total} {t("alerts", "项待处理")}
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 18px" }}>
        {bars.map((b) => (
          <button
            key={b.key}
            onClick={onJumpAlerts}
            style={{ display: "flex", flexDirection: "column", gap: 5, background: "transparent", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
              <span style={{ color: b.count > 0 ? "#1F2128" : "#8B919A", fontWeight: b.count > 0 ? 500 : 400 }}>{b.label}</span>
              <span className="font-dot" style={{ fontSize: 13, color: b.count > 0 ? b.color : "#9CA3AF" }}>{b.count}</span>
            </div>
            <div style={{ height: 7, borderRadius: 999, background: "#F1F2F4", overflow: "hidden" }}>
              <div style={{
                width: b.count > 0 ? `${Math.max(10, Math.round((b.count / maxC) * 100))}%` : "0%",
                height: "100%", borderRadius: 999, background: b.color,
                transition: "width 0.25s ease",
              }} />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/** 六大核心主线实时状态卡（无假百分比进度条，直显真实在推对象、当前节点与逾期卡点） */
export function WorkstreamChartCard({ onOpenTasks }: { onOpenTasks: () => void }) {
  const { isEn, t } = useLocale();
  const { data: briefing } = trpc.ai.briefing.useQuery(undefined, { staleTime: 60_000 });
  const rows = briefing?.charts?.workstreamStats ?? [];
  const totalOverdue = rows.reduce((s, r) => s + r.overdue, 0);

  return (
    <div className="ncard wb-card-pad" style={{ justifyContent: "space-between", height: "100%", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Core Workstreams", "六大主线当前状态")}</span>
          <span style={{ fontSize: 12, color: totalOverdue > 0 ? "#D64545" : "#6F767E", marginLeft: 8, fontWeight: totalOverdue > 0 ? 600 : 400 }}>
            {totalOverdue > 0 ? t(`${totalOverdue} overdue`, `${totalOverdue} 项卡点/逾期`) : t("All on track", "均在正常推进")}
          </span>
        </div>
        <button onClick={onOpenTasks} style={{ fontSize: 12, color: "#4B57E8", background: "#EEF2FF", border: "none", borderRadius: 999, padding: "4px 10px", cursor: "pointer", fontWeight: 500 }}>
          {t("Manage Tasks ↗", "去任务页管理 ↗")}
        </button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
        {rows.map((r) => {
          const meta = TRACK_META[r.key as TrackKey];
          const targetLink =
            r.key === "regulatory" ? "/crm?mod=compliance"
              : r.key === "logistics" ? "/crm?mod=business&sub=samples"
                : r.key === "commercial" ? "/crm?mod=business"
                  : r.key === "market_research" ? "/crm?mod=intel&sub=researchReports"
                    : null;
          const primaryBadge =
            r.key === "regulatory" ? (r.activeCount > 0 ? `进行中 ${r.activeCount} 项` : "暂无申报")
              : r.key === "logistics" ? (r.activeCount > 0 ? `${r.activeCount} 批在途` : r.closedSamplesCount > 0 ? `${r.closedSamplesCount} 批已达` : "无在途")
                : r.key === "commercial" ? `${r.activeCount} 个商机`
                  : r.key === "market_research" ? (r.openTasks > 0 ? `在写 ${r.openTasks} 篇` : "暂无在写")
                    : (r.openTasks > 0 ? `待办 ${r.openTasks}` : "暂无待办");
          const isActive = r.activeCount > 0 || r.openTasks > 0;
          const inner = (
            <div style={{ display: "flex", flexDirection: "column", gap: 3, padding: "7px 10px", borderRadius: 10, background: r.overdue > 0 ? "#FDF2F2" : "#F8F9FB", border: r.overdue > 0 ? "1px solid #FAD1D1" : "1px solid transparent" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: "#1F2128" }}>
                  <i style={{ width: 7, height: 7, borderRadius: 999, background: isActive ? meta.color : "#CBD5E1", display: "inline-block" }} />
                  {isEn ? meta.en : `${meta.en} · ${meta.label}`}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11 }}>
                  <span style={{ padding: "1px 8px", borderRadius: 999, background: isActive ? "#FFFFFF" : "transparent", color: isActive ? meta.color : "#9CA3AF", fontWeight: 600 }}>
                    {primaryBadge}
                  </span>
                  {r.openTasks > 0 && (r.key === "commercial" || r.key === "regulatory" || r.key === "logistics") && (
                    <span style={{ padding: "1px 7px", borderRadius: 999, background: "#EEF0F4", color: "#4B5563", fontWeight: 500 }}>
                      待办 {r.openTasks}
                    </span>
                  )}
                  {r.overdue > 0 && (
                    <span style={{ padding: "1px 7px", borderRadius: 999, background: "#FDECEC", color: "#D64545", fontWeight: 600 }}>
                      {r.overdue} 逾期
                    </span>
                  )}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "#6F767E", paddingLeft: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.headline}>
                {r.headline}
              </div>
            </div>
          );
          return targetLink ? (
            <Link key={r.key} to={targetLink} style={{ textDecoration: "none", display: "block" }}>
              {inner}
            </Link>
          ) : (
            <button key={r.key} onClick={onOpenTasks} style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer", textAlign: "left", width: "100%" }}>
              {inner}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 三大分子管线进度矩阵（点击任意格子滑出分子详情抽屉，聚合任务/比价/合同/付款/法规/物流） */
export function MoleculePipelineCard() {
  const { t } = useLocale();
  const { data: briefing } = trpc.ai.briefing.useQuery(undefined, { staleTime: 60_000 });
  const [drawer, setDrawer] = useState<null | { molecule: MoleculeTarget; tab: MoleculeTab }>(null);
  const rows = briefing?.charts?.moleculePipeline ?? [];

  const cell = (open: number, done: number, overdue: number) => {
    if (open === 0 && done === 0) return { text: "—", bg: "#F8F9FB", fg: "#9CA3AF" };
    if (overdue > 0) return { text: `${open} 在推 · ${overdue}逾`, bg: "#FDECEC", fg: "#D64545" };
    if (open > 0) return { text: `${open} 项在推`, bg: "#EEF2FF", fg: "#4B57E8" };
    return { text: `已结 ${done} ✓`, bg: "#E7F7EF", fg: "#138A53" };
  };

  return (
    <div className="ncard wb-card-pad" style={{ justifyContent: "space-between", height: "100%", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Molecule Pipeline", "核心分子管线矩阵")}</span>
          <span style={{ fontSize: 12, color: "#6F767E", marginLeft: 8 }}>bLF · hOPN · BLG</span>
        </div>
        <Link to="/crm?mod=compliance" style={{ fontSize: 12, color: "#4B57E8", textDecoration: "none", background: "#EEF2FF", padding: "4px 10px", borderRadius: 999, fontWeight: 500 }}>
          {t("Dossiers ↗", "法规材料 ↗")}
        </Link>
      </div>

      <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: "0 8px", textAlign: "center", fontSize: 12 }}>
        <thead>
          <tr style={{ color: "#6F767E", fontSize: 11.5 }}>
            <th style={{ textAlign: "left", fontWeight: 500, paddingBottom: 4 }}>{t("Molecule", "分子")}</th>
            <th style={{ fontWeight: 500, paddingBottom: 4 }}>Process Dev</th>
            <th style={{ fontWeight: 500, paddingBottom: 4 }}>Product Dev</th>
            <th style={{ fontWeight: 500, paddingBottom: 4 }}>Regulatory</th>
            <th style={{ fontWeight: 500, paddingBottom: 4 }}>Logistics</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isChassis = r.molecule === "CHASSIS";
            const meta = isChassis
              ? { label: "菌株", zh: "底盘/通用", color: "#1F2128", bg: "#EEF0F4" }
              : MOLECULE_META[r.molecule as MoleculeKey];
            const proc = cell(r.processDev.open, r.processDev.done, r.processDev.overdue);
            const prod = cell(r.productDev.open, r.productDev.done, r.productDev.overdue);
            const regStage = r.regulatory.stage ? COMPLIANCE_STAGE_META[normalizeComplianceStage(r.regulatory.stage)] : null;
            const regText = regStage
              ? regStage.short
              : r.regulatory.openTasks > 0 ? `${r.regulatory.openTasks} 待办` : "—";
            const dueShort = r.regulatory.nextDueDate ? r.regulatory.nextDueDate.slice(5) : null;
            const regSub = regStage
              ? (dueShort ? `${dueShort} 截` : r.regulatory.stage === "completed" ? "已获批" : "进行中")
              : null;
            const regTitle = [
              regStage?.zh,
              r.regulatory.currentStepTitle ? `当前：${r.regulatory.currentStepTitle}` : null,
              r.regulatory.nextDueDate ? `下一截止日：${r.regulatory.nextDueDate}` : "点击去设置节点时间",
            ].filter(Boolean).join(" | ");
            const regBg = r.regulatory.alerts > 0 ? "#FDECEC" : r.regulatory.items > 0 || r.regulatory.openTasks > 0 ? "#F3EEFF" : "#F8F9FB";
            const regFg = r.regulatory.alerts > 0 ? "#D64545" : r.regulatory.items > 0 || r.regulatory.openTasks > 0 ? "#7C3AED" : "#9CA3AF";
            const logText = r.logistics.activeSamples > 0
              ? `${r.logistics.activeSamples} 在途`
              : r.logistics.samplesTotal > 0
                ? `${r.logistics.samplesTotal} 已达`
                : r.logistics.openTasks > 0 ? `${r.logistics.openTasks} 任务` : "—";
            const logBg = r.logistics.overdue > 0 ? "#FDECEC" : r.logistics.activeSamples > 0 || r.logistics.openTasks > 0 ? "#E6F7F5" : r.logistics.samplesTotal > 0 ? "#E7F7EF" : "#F8F9FB";
            const logFg = r.logistics.overdue > 0 ? "#D64545" : r.logistics.activeSamples > 0 || r.logistics.openTasks > 0 ? "#0D9488" : r.logistics.samplesTotal > 0 ? "#138A53" : "#9CA3AF";
            const molKey = r.molecule as MoleculeTarget;
            return (
              <tr key={r.molecule}>
                <td style={{ textAlign: "left", paddingRight: 8 }}>
                  <button
                    type="button"
                    onClick={() => setDrawer({ molecule: molKey, tab: "all" })}
                    title={`点击展开 ${meta.label} 全部详情`}
                    style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: "none", padding: 0, cursor: "pointer" }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 12, padding: "3px 9px", borderRadius: 999, background: meta.bg, color: meta.color }}>{meta.label}</span>
                    <span style={{ fontSize: 11, color: "#6F767E" }}>{meta.zh}</span>
                  </button>
                </td>
                {[
                  { ...proc, sub: null as string | null, tip: `点击查看 ${meta.label} 工艺开发详情`, tab: "process_dev" as MoleculeTab },
                  { ...prod, sub: null as string | null, tip: `点击查看 ${meta.label} 产品开发与比价详情`, tab: "product_dev" as MoleculeTab },
                  { text: regText, sub: regSub, tip: regTitle || `点击查看 ${meta.label} 法规申报详情`, bg: regBg, fg: regFg, tab: "regulatory" as MoleculeTab },
                  { text: logText, sub: null as string | null, tip: `点击查看 ${meta.label} 物流与寄样详情`, bg: logBg, fg: logFg, tab: "logistics" as MoleculeTab },
                ].map((c, idx) => (
                  <td key={idx} style={{ padding: "0 3px" }}>
                    <button
                      type="button"
                      onClick={() => setDrawer({ molecule: molKey, tab: c.tab })}
                      title={c.tip}
                      style={{
                        width: "100%", border: "none", padding: c.sub ? "5px 6px" : "8px 6px", borderRadius: 10,
                        background: c.bg, color: c.fg, fontWeight: c.text === "—" ? 400 : 600, fontSize: 11.5,
                        cursor: "pointer", whiteSpace: "nowrap", lineHeight: 1.25,
                      }}
                    >
                      <div>{c.text}</div>
                      {c.sub && <div style={{ fontSize: 10, opacity: 0.85, fontWeight: 500, marginTop: 1 }}>{c.sub}</div>}
                    </button>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>

      <div style={{ fontSize: 11.5, color: "#6F767E" }}>
        {t("Click any cell to open the molecule drawer (tasks, quotes, contracts, regulatory & shipping).", "点击任意格子侧滑查看该分子的参与方、比价、合同、付款、法规与物流详情。")}
      </div>
      {drawer && (
        <MoleculeDrawer
          molecule={drawer.molecule}
          initialTab={drawer.tab}
          onClose={() => setDrawer(null)}
        />
      )}
    </div>
  );
}
