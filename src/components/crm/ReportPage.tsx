import { useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { OPP_STAGE_ORDER } from "./crmMeta";
import { CURRENCY_SYMBOL, type CurrencyCode } from "@contracts/crm";
import { fmtCurrency, oppStageLabel, useLocale } from "@/hooks/useLocale";

function Metric({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="ncard" style={{ padding: 16, background: "#F5F6F8", boxShadow: "none" }}>
      <div style={{ fontSize: 12, color: "#6F767E", marginBottom: 6 }}>{label}</div>
      <div className="font-dot" style={{ fontSize: 22, color: accent ? "var(--n-accent)" : "var(--n-text)" }}>
        {value}
      </div>
    </div>
  );
}

export function ReportPage() {
  const { locale, t } = useLocale();
  const [copied, setCopied] = useState(false);
  const { data, isLoading } = trpc.crm.opportunity.summary.useQuery();
  const { data: briefing } = trpc.ai.briefing.useQuery();
  const { data: shareToken } = trpc.report.getToken.useQuery();

  if (isLoading) {
    return (
      <div className="nlabel" style={{ padding: "40px 0", textAlign: "center" }}>
        {t("LOADING", "加载中")}<span className="n-blink">●</span>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="nlabel" style={{ padding: "40px 0", textAlign: "center" }}>
        {t("No summary data", "暂无汇总数据")}
      </div>
    );
  }

  const totalCount = Object.values(data.byStage).reduce((a, s) => a + s.count, 0);
  const reportPath = shareToken ? `/r/${shareToken}` : null;

  const copyLink = async () => {
    if (!reportPath) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${reportPath}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="ncard wb-card-pad" style={{ gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("CEO Weekly Report (Read-Only)", "老板只读周报（CEO Report）")}</div>
            <div style={{ fontSize: 12, color: "#6F767E", marginTop: 2 }}>
              {t("Unified Beijing-time metrics shared across Overview & briefings.", "与首页总览及总助周报共用统一北京时间与跨周逾期口径。")}
            </div>
          </div>
          {reportPath && (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button className="nbtn" onClick={() => void copyLink()}>
                {copied ? t("Copied!", "已复制") : t("Copy Share Link", "复制分享链接")}
              </button>
              <Link to={reportPath} target="_blank" rel="noopener noreferrer" className="nbtn nbtn-accent" style={{ textDecoration: "none" }}>
                {t("Open CEO Report ↗", "打开老板周报 ↗")}
              </Link>
            </div>
          )}
        </div>
        {briefing && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
            <Metric label={t("Overdue Tasks", "逾期任务")} value={String(briefing.overdueTasks.length)} accent={briefing.overdueTasks.length > 0} />
            <Metric label={t("Stale Suppliers", "待跟进供应商")} value={String(briefing.staleSuppliers?.length ?? 0)} accent={(briefing.staleSuppliers?.length ?? 0) > 0} />
            <Metric label={t("Pending Payments", "待核销付款")} value={String(briefing.pendingPayments?.length ?? 0)} />
            <Metric label={t("Compliance Alerts", "合规/IP 提醒")} value={String(briefing.upcomingCompliance?.length ?? 0)} />
            <Metric label={t("Open Risks", "未解风险")} value={String(briefing.openRisks.length)} accent={briefing.openRisks.length > 0} />
            <Metric label={t("Pending Samples", "待回访样品")} value={String(briefing.pendingSamples.length)} />
          </div>
        )}
      </div>

      <div className="ncard wb-card-pad" style={{ gap: 14 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Pipeline Overview (CNY Equiv.)", "商机管道总览（多币种折算人民币）")}</span>
          {data.byCurrency && Object.keys(data.byCurrency).length > 0 && (
            <span style={{ fontSize: 12, color: "#6F767E" }}>
              {Object.entries(data.byCurrency).map(([c, v]) => `${c} ${CURRENCY_SYMBOL[c as CurrencyCode] ?? ""}${new Intl.NumberFormat("zh-CN").format(Math.round(v))}`).join(" · ")}
            </span>
          )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
          <Metric label={t("Pipeline Total", "管道总值")} value={fmtCurrency(data.totalAmount, locale)} />
          <Metric label={t("Weighted Forecast", "加权预测")} value={fmtCurrency(data.weighted, locale)} />
          <Metric label={t("Stale Deals", "停滞商机")} value={String(data.staleCount)} accent />
          <Metric label={t("Due in 7d", "7日内动作")} value={String(data.nextDueCount)} />
          <Metric label={t("Total Deals", "商机总数")} value={String(totalCount)} />
        </div>
      </div>

      <section className="ncard wb-card-pad" style={{ gap: 12 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Amount by Stage", "各阶段金额分布")}</span>
        {totalCount === 0 ? (
          <div className="nlabel" style={{ textAlign: "center", padding: "24px 0" }}>
            {t("No opportunities yet.", "还没有商机，去“商机”页创建第一条吧")}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {OPP_STAGE_ORDER.map((stage) => {
              const s = data.byStage[stage];
              if (!s || s.count === 0) return null;
              return (
                <div key={stage} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderRadius: 12, background: "#F5F6F8" }}>
                  <span style={{ flex: "none", minWidth: 110, fontSize: 13, fontWeight: 500, color: "#1F2128" }}>{oppStageLabel(stage, locale)}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: "#6F767E" }}>{s.count} {t("deals", "个")}</span>
                  <span className="font-dot" style={{ flex: "none", fontSize: 14, color: "#1F2128" }}>{fmtCurrency(s.amount, locale)}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
