import { trpc } from "@/providers/trpc";
import { STAGE_LABELS } from "@contracts/crm";

/** 融资推进快照卡（展示 819 家投资人漏斗与重点跟进对象） */
export function InvestorsSnapshotCard() {
  const { data, isLoading } = trpc.ai.briefing.useQuery(undefined, { staleTime: 60_000 });

  if (isLoading || !data) {
    return <div className="nlabel" style={{ color: "var(--n-faint)" }}>加载融资快照…</div>;
  }

  const { activeInvestors } = data;
  const stages = ["contacted", "deck", "pitched", "dd", "ts", "closing"] as const;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minHeight: 0, flex: 1 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderBottom: "1px dashed var(--n-border)", paddingBottom: 6 }}>
        {stages.map((st) => (
          <span key={st} className="nlabel" style={{ fontSize: 10 }}>
            {STAGE_LABELS.investor[st]} <b className="font-dot" style={{ color: "#818cf8" }}>{activeInvestors.stageCounts[st] ?? 0}</b>
          </span>
        ))}
        <span className="nlabel" style={{ marginLeft: "auto", color: "var(--n-faint)" }}>
          总库 {activeInvestors.total}
        </span>
      </div>

      <div className="ndim-list" style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
        {activeInvestors.items.length === 0 && (
          <div className="nlabel" style={{ color: "var(--n-faint)", textAlign: "center", padding: "12px 0" }}>
            — 暂无活跃融资推进 · 去「底账 CRM → 融资」查看全部 —
          </div>
        )}
        {activeInvestors.items.map((inv) => (
          <div key={inv.id} style={{ display: "flex", alignItems: "baseline", gap: 6, padding: "4px 0", fontSize: 11, borderBottom: "1px dashed var(--n-border-soft)" }}>
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {inv.name}
              {inv.round && <span style={{ color: "var(--n-dim)", marginLeft: 6 }}>({inv.round})</span>}
            </span>
            <span className="nlabel" style={{ flex: "none", color: "#818cf8" }}>
              {STAGE_LABELS.investor[inv.stage] ?? inv.stage}
            </span>
            {inv.lastContactAt && (
              <span className="font-dot" style={{ flex: "none", fontSize: 10, color: "var(--n-dim)" }}>
                {inv.lastContactAt.slice(5)}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
