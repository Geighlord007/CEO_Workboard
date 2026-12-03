import { useMemo, useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { addDays, dayFmt, pad2, thisMondayStr } from "@/lib/dates";
import { fmtCurrency, oppStageLabel, oppStageShort, useLocale } from "@/hooks/useLocale";
import { CURRENCY_SYMBOL, type CurrencyCode } from "@contracts/crm";

/** Row 1 左英雄卡：商业管道总值 + 3 个内嵌浅灰子指标块 */
export function PipelineHeroCard({
  onJumpAlerts,
  onOpenAi,
}: {
  onJumpAlerts: () => void;
  onOpenAi: (prompt: string) => void;
}) {
  const { locale, t } = useLocale();
  const { data: summary } = trpc.crm.opportunity.summary.useQuery();
  const { data: briefing } = trpc.ai.briefing.useQuery(undefined, { staleTime: 60_000 });

  const totalAmount = summary?.totalAmount ?? 0;
  const weighted = summary?.weighted ?? 0;
  const openCount = summary
    ? Object.entries(summary.byStage).reduce((acc, [k, v]) => (k === "won" || k === "lost" ? acc : acc + v.count), 0)
    : 0;
  const staleCount = summary?.staleCount ?? 0;
  const counts = briefing?.activeInvestors.stageCounts ?? {};
  const tsOrDd = (counts.ts ?? 0) + (counts.dd ?? 0) + (counts.closing ?? 0);
  const activeInv =
    (counts.contacted ?? 0) +
    (counts.deck ?? 0) +
    (counts.pitched ?? 0) +
    tsOrDd;
  const alertTotal =
    (briefing?.overdueTasks.length ?? 0) +
    (briefing?.staleOpportunities.length ?? 0) +
    (briefing?.staleSuppliers?.length ?? 0) +
    (briefing?.pendingPayments?.length ?? 0) +
    (briefing?.upcomingCompliance?.length ?? 0) +
    (briefing?.staleDocs?.length ?? 0) +
    (briefing?.pendingSamples.length ?? 0) +
    (briefing?.openRisks.length ?? 0);
  const currencyEntries = Object.entries(summary?.byCurrency ?? {}).filter(([, v]) => v > 0);

  return (
    <div className="ncard wb-card-pad" style={{ justifyContent: "space-between", height: "100%" }}>
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Pipeline & Fundraising", "商业管道与资金推进")}</span>
          <button
            onClick={() => onOpenAi(t("Summarize key active deals and fundraising priorities.", "帮我总结当前进行中商机与融资推进的核心重点"))}
            style={{
              fontSize: 12, color: "#6F767E", background: "#F5F6F8", border: "none",
              borderRadius: 999, padding: "5px 12px", cursor: "pointer",
            }}
          >
            {t(`${openCount} Active`, `进行中 ${openCount} 项`)} ✦
          </button>
        </div>
        <div className="font-dot" style={{ fontSize: 34, lineHeight: 1.1, marginTop: 14, color: "#1F2128" }}>
          {fmtCurrency(totalAmount, locale)}
        </div>
        {currencyEntries.length > 0 && (
          <div style={{ fontSize: 11.5, color: "#4B57E8", marginTop: 6, fontWeight: 500 }}>
            {t("Original currencies: ", "原币种构成：")}
            {currencyEntries
              .map(([c, v]) => `${c} ${CURRENCY_SYMBOL[c as CurrencyCode] ?? ""}${new Intl.NumberFormat("zh-CN").format(Math.round(v))}`)
              .join(" · ")}
          </div>
        )}
        <div style={{ fontSize: 12, color: "#6F767E", marginTop: 8 }}>
          {t(
            `Across ${briefing?.stats.accounts ?? 0} accounts & ${briefing?.stats.companyLibrary ?? 0} industry companies;`,
            `覆盖 ${briefing?.stats.accounts ?? 0} 家客户与 ${briefing?.stats.companyLibrary ?? 0} 家行业公司底账；`,
          )}
          {totalAmount === 0 && openCount > 0
            ? t(
                ` ${openCount} open deals need amount estimates (edit in CRM → Opportunities).`,
                ` 其中 ${openCount} 项商机暂未填写金额（可在「CRM → 商机」补充）。`,
              )
            : t(` ${staleCount} deals need attention.`, ` 其中 ${staleCount} 项商机需重点推进。`)}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 12, marginTop: 22 }}>
        <div style={{ background: "#F5F6F8", borderRadius: 14, padding: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#6F767E" }}>
            <i style={{ width: 7, height: 7, borderRadius: 2, background: "#1F2128", display: "inline-block" }} />
            <span>{t("Weighted Forecast", "加权预测")}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
            <span className="font-dot" style={{ fontSize: 19, color: "#1F2128" }}>{fmtCurrency(weighted, locale)}</span>
            <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: "#E7F7EF", color: "#138A53" }}>
              {openCount} {t("open", "在谈")}
            </span>
          </div>
        </div>

        <div style={{ background: "#F5F6F8", borderRadius: 14, padding: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#6F767E" }}>
            <i style={{ width: 7, height: 7, borderRadius: 2, background: "#4B57E8", display: "inline-block" }} />
            <span>{t("Active Investors", "融资活跃机构")}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
            <span className="font-dot" style={{ fontSize: 19, color: "#1F2128" }}>{activeInv}{t("", " 家")}</span>
            <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: "#EEF2FF", color: "#4B57E8" }}>
              {t("DD/TS", "尽调/TS")} {tsOrDd}
            </span>
          </div>
        </div>

        <div
          onClick={onJumpAlerts}
          style={{ background: "#F5F6F8", borderRadius: 14, padding: 14, cursor: "pointer" }}
          title={t("Jump to Alerts", "点击查看待处理预警")}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#6F767E" }}>
            <i style={{ width: 7, height: 7, borderRadius: 2, background: "#D64545", display: "inline-block" }} />
            <span>{t("Pending Alerts", "待处理预警")}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
            <span className="font-dot" style={{ fontSize: 19, color: "#1F2128" }}>{alertTotal}{t("", " 项")}</span>
            <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 6, background: alertTotal > 0 ? "#FDECEC" : "#E7F7EF", color: alertTotal > 0 ? "#D64545" : "#138A53" }}>
              {briefing?.overdueTasks.length ?? 0} {t("overdue", "逾期")}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Row 1 右趋势卡：近 14 天完成任务平滑曲线 + 本周完成率 */
export function ExecutionSparklineCard({ onOpenTasks }: { onOpenTasks: () => void }) {
  const { t } = useLocale();
  const { data: counts } = trpc.task.counts.useQuery({ days: 14 });
  const { data: weekTasks } = trpc.task.listWeek.useQuery({ weekOf: thisMondayStr() });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    const map = new Map((counts ?? []).map((r) => [r.day, r.c]));
    return Array.from({ length: 14 }, (_, i) => {
      const day = dayFmt(addDays(new Date(), -(13 - i)));
      return { day, v: map.get(day) ?? 0 };
    });
  }, [counts]);

  const total = (weekTasks ?? []).length;
  const done = (weekTasks ?? []).filter((t) => t.done).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const maxV = Math.max(3, ...series.map((s) => s.v));

  const w = 320;
  const h = 92;
  const pts = series.map((s, i) => ({
    x: 10 + (i / 13) * (w - 20),
    y: 12 + (1 - s.v / maxV) * (h - 24),
    ...s,
  }));
  const pathD = pts.reduce((acc, p, i) => {
    if (i === 0) return `M ${p.x} ${p.y}`;
    const prev = pts[i - 1];
    const cx = (prev.x + p.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${p.y}, ${p.x} ${p.y}`;
  }, "");
  const areaD = `${pathD} L ${pts[pts.length - 1].x} ${h - 6} L ${pts[0].x} ${h - 6} Z`;
  const peakIdx = pts.reduce((best, p, i) => (p.v > pts[best].v ? i : best), 0);
  const shownIdx = hoverIdx ?? peakIdx;

  return (
    <div className="ncard wb-card-pad" style={{ justifyContent: "space-between", height: "100%" }}>
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Weekly Execution & 14d Trend", "本周执行与近 14 天趋势")}</span>
          <button
            onClick={onOpenTasks}
            title={t("Go to Tasks & Schedule", "前往任务与日程")}
            style={{ width: 32, height: 32, borderRadius: 10, border: "none", background: "#F5F6F8", color: "#1F2128", cursor: "pointer", fontSize: 13 }}
          >
            ↗
          </button>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12 }}>
          <span className="font-dot" style={{ fontSize: 28, color: "#1F2128" }}>{done} / {total}</span>
          <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 9px", borderRadius: 8, background: "#E7F7EF", color: "#138A53" }}>
            ↗ {pct}%
          </span>
        </div>
        <div style={{ fontSize: 12, color: "#6F767E", marginTop: 6 }}>
          {pts[shownIdx]
            ? t(`${pts[shownIdx].day.slice(5)}: ${pts[shownIdx].v} completed`, `${pts[shownIdx].day.slice(5)} 完成 ${pts[shownIdx].v} 项任务`)
            : t("14-day output pace", "最近 14 天产出节奏")}
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h + 18}`} style={{ width: "100%", height: 114, marginTop: 10, overflow: "visible" }}>
        <defs>
          <linearGradient id="wtcSpark" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1F2128" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#1F2128" stopOpacity="0" />
          </linearGradient>
        </defs>
        {pts.filter((_, i) => i % 2 === 0).map((p) => (
          <line key={p.day} x1={p.x} y1={10} x2={p.x} y2={h - 6} stroke="#E5E7EB" strokeDasharray="3 3" strokeWidth={1} />
        ))}
        <path d={areaD} fill="url(#wtcSpark)" />
        <path d={pathD} fill="none" stroke="#1F2128" strokeWidth={2.2} strokeLinecap="round" />
        {pts.map((p, i) => (
          <g key={p.day} onMouseEnter={() => setHoverIdx(i)} onMouseLeave={() => setHoverIdx(null)} style={{ cursor: "pointer" }}>
            <rect x={p.x - 10} y={0} width={20} height={h} fill="transparent" />
            {i === shownIdx && <circle cx={p.x} cy={p.y} r={4.5} fill="#1F2128" stroke="#FFFFFF" strokeWidth={2} />}
            {i % 3 === 0 && (
              <text x={p.x} y={h + 12} textAnchor="middle" fontSize={10} fill="#9CA3AF">
                {pad2(Number(p.day.slice(5, 7)))}.{p.day.slice(8)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Row 2 左环图：融资推进结构（819 家投资人真实阶段分布） */
export function InvestorDonutCard() {
  const { t } = useLocale();
  const { data: briefing } = trpc.ai.briefing.useQuery(undefined, { staleTime: 60_000 });
  const counts = briefing?.activeInvestors.stageCounts ?? {};
  const total = briefing?.activeInvestors.total ?? 0;

  const late = (counts.ts ?? 0) + (counts.dd ?? 0) + (counts.closing ?? 0);
  const early = (counts.contacted ?? 0) + (counts.deck ?? 0) + (counts.pitched ?? 0);
  const funded = counts.funded ?? 0;
  const activeTotal = late + early;
  const rest = Math.max(0, total - activeTotal);
  const safeTotal = Math.max(1, total);

  const c = 2 * Math.PI * 56;
  const seg1 = (rest / safeTotal) * c;
  const seg2 = (early / safeTotal) * c;
  const seg3 = (late / safeTotal) * c;

  return (
    <div className="ncard wb-card-pad" style={{ justifyContent: "space-between", height: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Funding Breakdown", "融资推进结构")}</span>
        <Link to="/crm?mod=funding" style={{ fontSize: 12, color: "#4B57E8", background: "#EEF2FF", padding: "4px 10px", borderRadius: 999, textDecoration: "none", fontWeight: 500 }}>
          {t("Pool", "总库")} {total} ↗
        </Link>
      </div>

      <Link to="/crm?mod=funding&stage=active" style={{ display: "flex", justifyContent: "center", margin: "10px 0", textDecoration: "none" }} title="点击查看活跃推进中的投资人">
        <svg viewBox="0 0 180 160" style={{ width: 176, height: 156 }}>
          <circle cx={90} cy={80} r={56} fill="none" stroke="#EAECEF" strokeWidth={18} strokeDasharray={`${Math.max(4, seg1 - 4)} ${c}`} transform="rotate(-110 90 80)" strokeLinecap="round" />
          <circle cx={90} cy={80} r={56} fill="none" stroke="#7C8492" strokeWidth={18} strokeDasharray={`${Math.max(4, seg2 - 4)} ${c}`} strokeDashoffset={-seg1} transform="rotate(-110 90 80)" strokeLinecap="round" />
          <circle cx={90} cy={80} r={56} fill="none" stroke="#1F2128" strokeWidth={18} strokeDasharray={`${Math.max(4, seg3 - 2)} ${c}`} strokeDashoffset={-(seg1 + seg2)} transform="rotate(-110 90 80)" strokeLinecap="round" />
          <text x={90} y={78} textAnchor="middle" fontSize={24} fontWeight={700} fill="#1F2128">{activeTotal}</text>
          <text x={90} y={96} textAnchor="middle" fontSize={10} fill="#6F767E">{funded > 0 ? t(`Active · ${funded} funded`, `活跃 · 已投 ${funded}`) : t("Active Pipeline", "活跃推进中 ↗")}</text>
        </svg>
      </Link>

      <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 8, fontSize: 12 }}>
        <Link to="/crm?mod=funding&stage=late" style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 9px", borderRadius: 999, background: "#F5F6F8", color: "#4B5563", textDecoration: "none" }}>
          <i style={{ width: 8, height: 8, borderRadius: 999, background: "#1F2128", display: "inline-block" }} />{t("DD/TS", "尽调/TS")} <b style={{ color: "#1F2128" }}>{late}</b>
        </Link>
        <Link to="/crm?mod=funding&stage=early" style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 9px", borderRadius: 999, background: "#F5F6F8", color: "#4B5563", textDecoration: "none" }}>
          <i style={{ width: 8, height: 8, borderRadius: 999, background: "#7C8492", display: "inline-block" }} />{t("Contacted", "接触中")} <b style={{ color: "#1F2128" }}>{early}</b>
        </Link>
        <Link to="/crm?mod=funding&stage=to_contact" style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 9px", borderRadius: 999, background: "#F5F6F8", color: "#4B5563", textDecoration: "none" }}>
          <i style={{ width: 8, height: 8, borderRadius: 999, background: "#CBD5E1", display: "inline-block" }} />{t("Pool", "待触达")} <b style={{ color: "#1F2128" }}>{rest}</b>
        </Link>
      </div>
    </div>
  );
}

/** Row 2 右柱状图：商机各阶段金额与数量分布（真实 SQL 聚合，点击柱体切换悬浮详情） */
export function StageActivityBarCard() {
  const { locale, t } = useLocale();
  const { data: summary } = trpc.crm.opportunity.summary.useQuery();
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const stages = ["identify", "tech_discussion", "proposal_quote", "sample_poc", "contract", "delivery", "won"] as const;
  const rows = stages.map((k) => ({
    key: k,
    label: oppStageLabel(k, locale),
    count: summary?.byStage[k]?.count ?? 0,
    amount: summary?.byStage[k]?.amount ?? 0,
  }));
  const maxAmt = Math.max(10000, ...rows.map((r) => r.amount));
  const defaultStage = rows.reduce((best, r) => (r.amount > best.amount || (r.amount === best.amount && r.count > best.count) ? r : best), rows[0]);
  const selected = rows.find((r) => r.key === activeKey) ?? defaultStage;

  return (
    <div className="ncard wb-card-pad" style={{ justifyContent: "space-between", position: "relative", height: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Stage Distribution", "商机阶段分布")}</span>
          <span className="wb-desktop-only" style={{ fontSize: 12, color: "#6F767E", marginLeft: 8 }}>{t("Click a bar to inspect volume & count", "点击柱体查看各阶段金额与项目数")}</span>
        </div>
        <Link
          to={`/crm?mod=business&sub=oppsTable&stage=${selected.key}`}
          style={{ fontSize: 12, color: "#4B57E8", background: "#EEF2FF", padding: "4px 10px", borderRadius: 999, textDecoration: "none", fontWeight: 500 }}
        >
          {selected.label} · {selected.count} {t("deals", "项")} · {fmtCurrency(selected.amount, locale)} ↗
        </Link>
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 8, height: 176, marginTop: 18, paddingTop: 16, borderBottom: "1px dashed #E5E7EB" }}>
        {rows.map((r) => {
          const on = r.key === selected.key;
          const barH = Math.max(18, Math.round((r.amount / maxAmt) * 116));
          const cntH = Math.max(10, Math.min(36, r.count * 10));
          return (
            <button
              key={r.key}
              onClick={() => setActiveKey(r.key)}
              style={{
                flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
                background: "transparent", border: "none", cursor: "pointer", padding: 0, minWidth: 0,
              }}
            >
              <div style={{ width: "100%", maxWidth: 38, display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ height: barH, borderRadius: 10, background: on ? "#1F2128" : "#EEF0F3", transition: "background-color 0.15s ease" }} />
                <div style={{ height: cntH, borderRadius: 8, background: on ? "#8E95A2" : "#F5F6F8" }} />
              </div>
              <span style={{ fontSize: 11, paddingBottom: 6, color: on ? "#1F2128" : "#9CA3AF", fontWeight: on ? 600 : 400, whiteSpace: "nowrap" }}>
                {oppStageShort(r.key, locale)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
