import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { riskLevelLabel, useLocale } from "@/hooks/useLocale";

const LEVELS = ["high", "mid", "low"] as const;
const LEVEL_COLOR: Record<string, string> = {
  high: "var(--n-accent)",
  mid: "var(--n-text)",
  low: "var(--n-faint)",
};

export function RisksCard({ compact }: { compact: boolean }) {
  const { locale, t } = useLocale();
  const utils = trpc.useUtils();
  const { data: risks } = trpc.risk.list.useQuery();
  const invalidate = () => {
    void utils.risk.list.invalidate();
    void utils.ai.briefing.invalidate();
  };
  const create = trpc.risk.create.useMutation({ onSuccess: invalidate });
  const setResolved = trpc.risk.setResolved.useMutation({ onSuccess: invalidate });
  const remove = trpc.risk.remove.useMutation({ onSuccess: invalidate });

  const [title, setTitle] = useState("");
  const [needFrom, setNeedFrom] = useState("");
  const [level, setLevel] = useState<(typeof LEVELS)[number]>("mid");

  const submit = () => {
    const v = title.trim();
    if (!v || create.isPending) return;
    create.mutate({ title: v, needFrom: needFrom.trim() || null, level });
    setTitle("");
    setNeedFrom("");
  };

  const open = (risks ?? []).filter((r) => !r.resolved);
  const done = (risks ?? []).filter((r) => r.resolved);

  return (
    <>
      <div className="ndim-list" style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
        {open.length === 0 && (
          <div className="nlabel" style={{ textAlign: "center", padding: "16px 0" }}>{t("— No blockers · All clear —", "— 无阻塞 · 一路绿灯 —")}</div>
        )}
        {open.map((r) => (
          <div key={r.id} style={{ display: "flex", gap: 8, padding: "7px 0", borderBottom: "1px solid #F1F2F4", alignItems: "flex-start" }}>
            <i style={{ width: 8, height: 8, borderRadius: 2, background: LEVEL_COLOR[r.level], flex: "none", marginTop: 5 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, lineHeight: 1.5 }}>{r.title}</div>
              {!compact && (r.detail || r.needFrom) && (
                <div style={{ fontSize: 11.5, color: "var(--n-dim)", lineHeight: 1.6, marginTop: 2 }}>
                  {r.detail}
                  {r.needFrom && <span style={{ color: r.level === "high" ? "var(--n-accent)" : "var(--n-dim)" }}> → {t("Need", "需")} {r.needFrom}</span>}
                </div>
              )}
            </div>
            <button className="nicon" title={t("Resolve", "标记解决")} onClick={() => setResolved.mutate({ id: r.id, resolved: true })}>✓</button>
            <button className="nicon" title={t("Delete", "删除")} onClick={() => remove.mutate({ id: r.id })}>×</button>
          </div>
        ))}
        {done.map((r) => (
          <div key={r.id} style={{ display: "flex", gap: 8, padding: "6px 0", opacity: 0.45, alignItems: "baseline" }}>
            <i style={{ width: 7, height: 7, borderRadius: 2, background: "var(--n-faint)", flex: "none" }} />
            <span style={{ flex: 1, fontSize: 12, textDecoration: "line-through" }}>{r.title}</span>
            <button className="nicon" title={t("Reopen", "重新打开")} onClick={() => setResolved.mutate({ id: r.id, resolved: false })}>↺</button>
            <button className="nicon" title={t("Delete", "删除")} onClick={() => remove.mutate({ id: r.id })}>×</button>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 6, marginTop: 10, flex: "none", flexWrap: "wrap" }}>
        <input className="ninput" style={{ flex: 2, minWidth: 110 }} placeholder={t("New risk / blocker…", "新风险 / 阻塞…")} value={title}
          onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} maxLength={200} />
        <input className="ninput" style={{ flex: 1, minWidth: 72 }} placeholder={t("Need from", "需谁支持")} value={needFrom}
          onChange={(e) => setNeedFrom(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} maxLength={50} />
        <button className="nbtn" style={level === "high" ? { color: "var(--n-accent)", borderColor: "var(--n-accent)" } : {}}
          onClick={() => setLevel(LEVELS[(LEVELS.indexOf(level) + 1) % LEVELS.length])} title={t("Cycle severity", "点击切换级别")}>
          {riskLevelLabel(level, locale)}
        </button>
        <button className="nbtn nbtn-accent" onClick={submit} disabled={create.isPending}>＋</button>
      </div>
    </>
  );
}
