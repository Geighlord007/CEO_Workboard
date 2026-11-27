import { useParams } from "react-router";
import { trpc } from "@/providers/trpc";
import { useTheme } from "@/hooks/useTheme";
import { LangToggle } from "@/components/LocaleControls";
import {
  fmtCurrency,
  oppStageLabel,
  relStageLabel,
  riskLevelLabel,
  trackLabel,
  useLocale,
} from "@/hooks/useLocale";
import { diffDays, pad2, todayStr } from "@/lib/dates";
import { PRIORITY_LABEL, TRACK_KEYS, TRACK_META } from "@contracts/dash";

/**
 * 老板周报只读视图（手机端优先）：/r/:token 公开访问
 * 五大决策板块：红灯预警 / 业务商机管道 / 融资与采购进展 / 本周与下周任务 / 最近跟进与里程碑
 */
export default function Report() {
  const { token = "" } = useParams();
  useTheme();
  const { locale, t } = useLocale();
  const { data, isLoading, error } = trpc.report.byToken.useQuery(
    { token },
    { retry: false, staleTime: 60_000 },
  );

  const wrap: React.CSSProperties = {
    maxWidth: 920,
    margin: "0 auto",
    padding: "20px 14px 48px",
  };

  if (isLoading) {
    return (
      <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
        <span className="nlabel">LOADING<span className="n-blink">●</span></span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div className="font-dot" style={{ fontSize: 28 }}>404</div>
          <div className="nlabel" style={{ marginTop: 8 }}>{t("Report link is invalid or expired", "周报链接无效或已过期")}</div>
        </div>
      </div>
    );
  }

  const today = todayStr();
  const doneList = data.weekTasks.filter((tk) => tk.done);
  const doingList = data.weekTasks.filter((tk) => !tk.done);
  const pct = data.weekTasks.length ? Math.round((doneList.length / data.weekTasks.length) * 100) : 0;
  const nextMs = data.milestones.find((m) => diffDays(today, m.targetDate) >= 0);

  const sectionHead = (text: string, count?: number, danger?: boolean) => (
    <div style={{ display: "flex", alignItems: "baseline", gap: 8, borderBottom: "1px solid var(--n-border)", paddingBottom: 6, margin: "22px 0 6px" }}>
      <span className="nlabel" style={{ fontSize: 11, color: "var(--n-text)" }}>
        <span style={{ color: danger ? "var(--n-accent)" : "#818cf8" }}>● </span>{text}
      </span>
      {count != null && <span className="font-dot" style={{ color: "var(--n-dim)", fontSize: 12 }}>{count}</span>}
    </div>
  );

  return (
    <div style={wrap}>
      <header style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span className="font-dot" style={{ fontSize: 19 }}>{t("WorkBoard · CEO Weekly", "WorkBoard · CEO 周报")}</span>
        <span className="nlabel">{data.weekOf.slice(5).replace("-", ".")} — {data.nextWeekOf.slice(5).replace("-", ".")}</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
          <LangToggle />
          <span className="nlabel" style={{ color: "var(--n-faint)" }}>{t("Read-only · Live", "只读 · 实时")}</span>
        </span>
      </header>

      {/* 核心指标条（移动端 2 列 / 桌面端自适应） */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))", gap: 10, marginTop: 14 }}>
        <div className="ncard" style={{ padding: "12px 14px" }}>
          <div className="font-dot" style={{ fontSize: 28, lineHeight: 1 }}>{pct}<span style={{ fontSize: "0.45em", color: "var(--n-dim)" }}>%</span></div>
          <div className="nlabel" style={{ marginTop: 6 }}>{t(`Weekly Tasks (${doneList.length}/${data.weekTasks.length})`, `周任务 (${doneList.length}/${data.weekTasks.length})`)}</div>
        </div>
        <div className="ncard" style={{ padding: "12px 14px" }}>
          <div className="font-dot" style={{ fontSize: 24, lineHeight: 1.1 }}>{fmtCurrency(data.pipeline.totalAmount, locale)}</div>
          <div className="nlabel" style={{ marginTop: 6 }}>{t("Pipeline · Weighted", "商机管道 · 加权")} {fmtCurrency(data.pipeline.weighted, locale)}</div>
        </div>
        <div className="ncard" style={{ padding: "12px 14px" }}>
          <div className="font-dot" style={{ fontSize: 28, lineHeight: 1 }}>{data.fundraising.activeCount}</div>
          <div className="nlabel" style={{ marginTop: 6 }}>{t("Active Investors /", "融资跟进中 /")} {data.fundraising.total}</div>
        </div>
        <div className="ncard" style={{ padding: "12px 14px" }}>
          <div className="font-dot" style={{ fontSize: 28, lineHeight: 1, color: data.risks.length || data.alerts.overdueTasksCount ? "var(--n-accent)" : "var(--n-text)" }}>
            {data.risks.length + data.alerts.overdueTasksCount}
          </div>
          <div className="nlabel" style={{ marginTop: 6 }}>{t("Risks & Overdue", "红灯风险 & 逾期")}</div>
        </div>
        {nextMs && (
          <div className="ncard" style={{ padding: "12px 14px" }}>
            <div className="font-dot" style={{ fontSize: 28, lineHeight: 1, color: diffDays(today, nextMs.targetDate) <= 3 ? "var(--n-accent)" : "var(--n-text)" }}>
              D-{diffDays(today, nextMs.targetDate)}
            </div>
            <div className="nlabel" style={{ marginTop: 6 }}>{nextMs.title}</div>
          </div>
        )}
      </div>

      {/* 1. 红灯风险与预警 */}
      {sectionHead(t("Red-Flag Risks & Alerts", "红灯风险与需关注预警"), data.risks.length + data.alerts.staleOpps.length, true)}
      {data.risks.length === 0 && data.alerts.staleOpps.length === 0 && data.alerts.overdueTasksCount === 0 && (
        <div className="nlabel" style={{ padding: "8px 0" }}>{t("— No red-flag blockers —", "— 当前无红灯阻塞 —")}</div>
      )}
      {data.risks.map((r) => (
        <div key={r.id} style={{ display: "flex", gap: 8, padding: "7px 0", borderBottom: "1px dashed var(--n-border-soft)", fontSize: 13 }}>
          <i style={{ width: 8, height: 8, borderRadius: 2, marginTop: 5, flex: "none", background: r.level === "high" ? "var(--n-accent)" : "var(--n-dim)" }} />
          <div style={{ flex: 1 }}>
            <div>{r.title} <span className="nlabel" style={{ fontSize: 10 }}>[{riskLevelLabel(r.level, locale)}]</span></div>
            {r.detail && <div style={{ fontSize: 11, color: "var(--n-dim)", marginTop: 2 }}>{r.detail}</div>}
            {r.needFrom && <div style={{ fontSize: 11, color: "var(--n-accent)", marginTop: 2 }}>→ {t(`Need ${r.needFrom}`, `需 ${r.needFrom} 支持`)}</div>}
          </div>
        </div>
      ))}
      {data.alerts.staleOpps.map((o) => (
        <div key={o.id} style={{ display: "flex", gap: 8, padding: "6px 0", borderBottom: "1px dashed var(--n-border-soft)", fontSize: 12 }}>
          <span className="nlabel nlabel-accent" style={{ flex: "none" }}>{t("Stale Deal", "停滞商机")}</span>
          <span style={{ flex: 1 }}>{o.accountName} · {o.title}</span>
          <span className="nlabel">{oppStageLabel(o.stage, locale)}</span>
        </div>
      ))}

      {/* 2. 业务商机管道 */}
      {sectionHead(t("Sales Pipeline", "业务商机管道"), data.pipeline.openCount)}
      {data.pipeline.topOpps.length === 0 && <div className="nlabel" style={{ padding: "8px 0" }}>{t("— No open opportunities —", "— 暂无进行中商机 —")}</div>}
      {data.pipeline.topOpps.map((o) => (
        <div key={o.id} style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "6px 0", borderBottom: "1px dashed var(--n-border-soft)", fontSize: 12 }}>
          <span style={{ flex: 1, minWidth: 0 }}>{o.accountName} · <span style={{ color: "var(--n-dim)" }}>{o.title}</span></span>
          <span className="nlabel" style={{ color: "#4f46e5" }}>{oppStageLabel(o.stage, locale)}</span>
          {o.amountCny != null && <span className="font-dot" style={{ fontSize: 12 }}>{fmtCurrency(o.amountCny, locale)}</span>}
        </div>
      ))}

      {/* 3. 融资与采购进展 */}
      {sectionHead(t("Fundraising & Procurement", "融资与采购进展"), data.fundraising.activeCount + data.procurement.activeCount)}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12, marginTop: 6 }}>
        <div className="ncard" style={{ padding: 12 }}>
          <div className="nlabel" style={{ marginBottom: 8 }}>{t(`Fundraising (Top ${data.fundraising.topActive.length} Active)`, `融资跟进（重点推进 ${data.fundraising.topActive.length} 家）`)}</div>
          {data.fundraising.topActive.length === 0 && <div className="nlabel" style={{ color: "var(--n-faint)" }}>{t("— No active investors —", "— 暂无推进中投资人 —")}</div>}
          {data.fundraising.topActive.map((inv) => (
            <div key={inv.id} style={{ display: "flex", gap: 6, padding: "4px 0", borderBottom: "1px dashed var(--n-border-soft)", fontSize: 12 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{inv.name}</span>
              <span className="nlabel" style={{ color: "#4f46e5" }}>{relStageLabel("investor", inv.stage, locale)}</span>
            </div>
          ))}
        </div>
        <div className="ncard" style={{ padding: 12 }}>
          <div className="nlabel" style={{ marginBottom: 8 }}>
            {t(
              `Procurement & Suppliers (${data.procurement.activeCount} active · ${data.procurement.executingCount} contracted)`,
              `采购与供应商（在谈/执行 ${data.procurement.activeCount} · 合同 ${data.procurement.executingCount}）`,
            )}
          </div>
          {data.procurement.alerts.length === 0 && <div className="nlabel" style={{ color: "var(--n-faint)" }}>{t("— No high-risk / single-source alerts —", "— 无高风险/单一来源预警 —")}</div>}
          {data.procurement.alerts.map((s) => (
            <div key={s.id} style={{ display: "flex", gap: 6, padding: "4px 0", borderBottom: "1px dashed var(--n-border-soft)", fontSize: 12 }}>
              <span style={{ flex: 1 }}>{s.name}</span>
              {s.risk === "H" && <span className="nlabel nlabel-accent">{t("High Risk", "高风险")}</span>}
              {s.singleSource && <span className="nlabel">{t("Single-Src", "单源")}</span>}
            </div>
          ))}
        </div>
      </div>

      {/* 4. 本周任务与下周计划 */}
      {sectionHead(t("This Week Tasks & Next Week Plan", "本周任务与下周计划"), doingList.length + doneList.length)}
      {TRACK_KEYS.map((tk) => {
        const list = doingList.filter((item) => item.track === tk);
        if (!list.length) return null;
        return (
          <div key={tk}>
            <div className="nlabel" style={{ padding: "8px 0 2px", color: "var(--n-faint)" }}>[{TRACK_META[tk].short}] {trackLabel(tk, locale)} · {t("Active", "进行中")}</div>
            {list.map((item) => (
              <div key={item.id} style={{ display: "flex", gap: 8, padding: "5px 0", borderBottom: "1px dashed var(--n-border-soft)", fontSize: 12 }}>
                <span style={{ flex: 1 }}>{item.title}</span>
                <span className="font-dot" style={{ fontSize: 10, color: item.priority === 0 ? "var(--n-accent)" : "var(--n-dim)" }}>{PRIORITY_LABEL[item.priority]}</span>
                {item.dueDate && <span className="nlabel" style={{ fontSize: 10 }}>{item.dueDate.slice(5)}</span>}
              </div>
            ))}
          </div>
        );
      })}
      {doneList.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div className="nlabel" style={{ color: "var(--n-faint)", marginBottom: 4 }}>{t(`Completed this week (${doneList.length})`, `本周已完成 ${doneList.length} 项`)}</div>
          {doneList.slice(0, 8).map((item) => (
            <div key={item.id} style={{ display: "flex", gap: 6, padding: "3px 0", fontSize: 12, color: "var(--n-dim)" }}>
              <span style={{ color: "#4f46e5" }}>✓</span>
              <span style={{ flex: 1 }}>{item.title}</span>
            </div>
          ))}
        </div>
      )}
      {data.nextTasks.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div className="nlabel" style={{ color: "var(--n-faint)", marginBottom: 4 }}>{t(`Next Week Focus (${data.nextTasks.length})`, `下周重点 (${data.nextTasks.length})`)}</div>
          {data.nextTasks.map((item) => (
            <div key={item.id} style={{ display: "flex", gap: 8, padding: "4px 0", borderBottom: "1px dashed var(--n-border-soft)", fontSize: 12 }}>
              <span style={{ flex: 1 }}>{item.title}</span>
              <span className="nlabel">[{TRACK_META[item.track].short}]</span>
            </div>
          ))}
        </div>
      )}

      {/* 5. 最近跟进与关键节点 */}
      {sectionHead(t("Recent Follow-ups & Milestones", "最近跟进与关键节点"), data.recentFollowups.length)}
      {data.recentFollowups.map((f) => (
        <div key={f.id} style={{ display: "flex", gap: 8, padding: "5px 0", borderBottom: "1px dashed var(--n-border-soft)", fontSize: 12 }}>
          <span className="font-dot" style={{ color: "var(--n-dim)", flex: "none" }}>{f.followDate.slice(5)}</span>
          <span style={{ flex: 1 }}>{f.entityName} · <span style={{ color: "var(--n-dim)" }}>{f.title}</span></span>
        </div>
      ))}
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", padding: "10px 0" }}>
        {data.milestones.map((m) => {
          const d = diffDays(today, m.targetDate);
          return (
            <div key={m.id}>
              <span className="font-dot" style={{ fontSize: 18, color: d < 0 ? "var(--n-faint)" : d <= 3 ? "var(--n-accent)" : "var(--n-text)" }}>
                {d >= 0 ? `D-${d}` : `D+${-d}`}
              </span>
              <div className="nlabel" style={{ marginTop: 2 }}>{m.title} · {m.targetDate.slice(5)}</div>
            </div>
          );
        })}
      </div>

      <footer style={{ marginTop: 28, borderTop: "1px solid var(--n-border)", paddingTop: 10 }}>
        <span className="nlabel" style={{ color: "var(--n-faint)" }}>
          {t("WorkBoard Chief-of-Staff Desk · As of", "WorkBoard 首席幕僚工作台自动聚合 · 截至")} {pad2(data.generatedAt.getMonth() + 1)}.{pad2(data.generatedAt.getDate())} {pad2(data.generatedAt.getHours())}:{pad2(data.generatedAt.getMinutes())}
        </span>
      </footer>
    </div>
  );
}
