import { trpc } from "@/providers/trpc";
import { OPP_STAGE_ORDER } from "./crmMeta";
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
  const { data, isLoading } = trpc.crm.opportunity.summary.useQuery();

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

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="ncard wb-card-pad" style={{ gap: 14 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Pipeline Overview", "商机管道总览")}</span>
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
