import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { diffDays, todayStr } from "@/lib/dates";
import { useLocale } from "@/hooks/useLocale";

export function MilestonesCard() {
  const { t } = useLocale();
  const utils = trpc.useUtils();
  const { data: ms } = trpc.milestone.list.useQuery();
  const invalidate = () => {
    void utils.milestone.list.invalidate();
    void utils.ai.briefing.invalidate();
  };
  const create = trpc.milestone.create.useMutation({ onSuccess: invalidate });
  const update = trpc.milestone.update.useMutation({ onSuccess: invalidate });
  const remove = trpc.milestone.remove.useMutation({ onSuccess: invalidate });

  const [editing, setEditing] = useState<null | {
    id?: number;
    title: string;
    startDate: string;
    targetDate: string;
  }>(null);

  const today = todayStr();
  const submitForm = () => {
    if (!editing || !editing.title.trim()) return;
    const payload = {
      title: editing.title.trim(),
      startDate: editing.startDate || today,
      targetDate: editing.targetDate || today,
    };
    if (editing.id != null) update.mutate({ id: editing.id, ...payload });
    else create.mutate(payload);
    setEditing(null);
  };

  return (
    <div className="ncard wb-panel-pad">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Milestones", "关键里程碑")}</span>
        <button
          className="nbtn"
          style={{ padding: "4px 10px" }}
          onClick={() => setEditing({ title: "", startDate: today, targetDate: today })}
        >
          ＋ {t("Milestone", "节点")}
        </button>
      </div>

      {editing && (
        <div style={{ marginBottom: 12, padding: 12, borderRadius: 12, background: "#F5F6F8", display: "flex", flexDirection: "column", gap: 8 }}>
          <input
            className="ninput"
            style={{ background: "#FFFFFF" }}
            autoFocus
            placeholder={t("Milestone name, e.g. Q4 Board Meeting", "节点名称，如：Q4 董事会")}
            value={editing.title}
            onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && submitForm()}
            maxLength={100}
          />
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <input className="ninput" style={{ background: "#FFFFFF" }} type="date" value={editing.startDate} onChange={(e) => setEditing({ ...editing, startDate: e.target.value })} />
            <span className="nlabel">→</span>
            <input className="ninput" style={{ background: "#FFFFFF" }} type="date" value={editing.targetDate} onChange={(e) => setEditing({ ...editing, targetDate: e.target.value })} />
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="nbtn nbtn-accent" onClick={submitForm} disabled={create.isPending || update.isPending}>{t("Save", "保存")}</button>
            <button className="nbtn" onClick={() => setEditing(null)}>{t("Cancel", "取消")}</button>
          </div>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {(ms ?? []).length === 0 && <div className="nlabel" style={{ padding: "8px 0" }}>{t("No milestones yet", "暂无关键节点")}</div>}
        {(ms ?? []).map((m) => {
          const remain = diffDays(today, m.targetDate);
          const total = Math.max(diffDays(m.startDate, m.targetDate), 1);
          const pct = Math.max(0, Math.min(100, Math.round(((total - Math.max(0, remain)) / total) * 100)));
          return (
            <div key={m.id} style={{ padding: 10, borderRadius: 12, background: "#F5F6F8" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ flex: 1, fontSize: 13, fontWeight: 500, color: "#1F2128" }}>{m.title}</span>
                <span className="font-dot" style={{ fontSize: 12, color: remain <= 3 ? "#D64545" : "#1F2128" }}>
                  {remain >= 0 ? `D-${remain}` : `D+${-remain}`}
                </span>
                <button className="nicon" title={t("Edit", "编辑")} onClick={() => setEditing({ id: m.id, title: m.title, startDate: m.startDate, targetDate: m.targetDate })}>✎</button>
                <button className="nicon" title={t("Delete", "删除")} onClick={() => remove.mutate({ id: m.id })}>×</button>
              </div>
              <div style={{ height: 4, borderRadius: 999, background: "#E5E7EB", marginTop: 8, overflow: "hidden" }}>
                <div style={{ width: `${pct}%`, height: "100%", background: remain <= 3 ? "#D64545" : "#1F2128", borderRadius: 999 }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
