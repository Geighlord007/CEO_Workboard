import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { diffDays, thisMondayStr, nextMondayStr, todayStr } from "@/lib/dates";
import { trackLabel, useLocale } from "@/hooks/useLocale";
import { PRIORITY_LABEL, TRACK_KEYS, TRACK_META, type TrackKey } from "@contracts/dash";

/** 周任务：按业务线分组，支持新增/删除/勾选完成；可切到下周计划 */
export function TasksCard({ compact }: { compact: boolean }) {
  const { locale, t } = useLocale();
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<"cur" | "next">("cur");
  const weekOf = tab === "cur" ? thisMondayStr() : nextMondayStr();

  const { data: tasks } = trpc.task.listWeek.useQuery({ weekOf });
  const invalidate = () => {
    void utils.task.listWeek.invalidate();
    void utils.task.counts.invalidate();
    void utils.task.listDated.invalidate();
    void utils.ai.briefing.invalidate();
  };
  const toggle = trpc.task.toggle.useMutation({ onSuccess: invalidate });
  const create = trpc.task.create.useMutation({ onSuccess: invalidate });
  const update = trpc.task.update.useMutation({ onSuccess: invalidate });
  const remove = trpc.task.remove.useMutation({ onSuccess: invalidate });

  // 新增表单状态
  const [title, setTitle] = useState("");
  const [track, setTrack] = useState<TrackKey>("bd");
  const [priority, setPriority] = useState(1);
  const [due, setDue] = useState("");

  // 编辑状态
  const [editing, setEditing] = useState<null | {
    id: number;
    title: string;
    track: TrackKey;
    priority: number;
    dueDate: string;
  }>(null);

  const startEdit = (t: {
    id: number;
    title: string;
    track: string;
    priority: number;
    dueDate: string | null;
  }) =>
    setEditing({
      id: t.id,
      title: t.title,
      track: t.track as TrackKey,
      priority: t.priority,
      dueDate: t.dueDate ?? "",
    });

  const saveEdit = () => {
    if (!editing || !editing.title.trim()) return;
    update.mutate({
      id: editing.id,
      title: editing.title.trim(),
      track: editing.track,
      priority: editing.priority,
      dueDate: editing.dueDate || null,
    });
    setEditing(null);
  };

  const submit = () => {
    const v = title.trim();
    if (!v || create.isPending) return;
    create.mutate({ title: v, track, priority, dueDate: due || null, weekOf });
    setTitle("");
    setDue("");
  };

  const today = todayStr();

  return (
    <>
      {/* 周切换 */}
      <div style={{ display: "flex", gap: 6, marginBottom: compact ? 6 : 10, flex: "none" }}>
        {(["cur", "next"] as const).map((k) => (
          <button
            key={k}
            className="nbtn"
            style={tab === k ? { background: "#1F2128", color: "#FFFFFF", borderColor: "#1F2128" } : {}}
            onClick={() => setTab(k)}
          >
            {k === "cur" ? t("This Week", "本周") : t("Next Week", "下周")}
          </button>
        ))}
        <span className="nlabel" style={{ marginLeft: "auto", alignSelf: "center" }}>
          {(tasks ?? []).filter((tk) => tk.done).length}/{(tasks ?? []).length} {t("done", "完成")}
        </span>
      </div>

      <div className="ndim-list" style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
        {TRACK_KEYS.map((tk) => {
          const list = (tasks ?? []).filter((item) => item.track === tk);
          if (list.length === 0) return null;
          const doneN = list.filter((item) => item.done).length;
          return (
            <div key={tk} style={{ marginBottom: 8 }}>
              <div className="nlabel" style={{ padding: "6px 0 4px", borderBottom: "1px solid #F1F2F4", fontWeight: 600 }}>
                [{TRACK_META[tk].short}] {trackLabel(tk, locale)}
                <span style={{ float: "right", letterSpacing: "0.06em" }}>{doneN}/{list.length}</span>
              </div>
              {list.map((item) => {
                const overdue = !item.done && item.dueDate != null && item.dueDate < today;
                if (editing?.id === item.id) {
                  return (
                    <div key={item.id} style={{ padding: "8px 0", borderBottom: "1px solid #F1F2F4", display: "flex", flexDirection: "column", gap: 6 }}>
                      <input
                        className="ninput"
                        autoFocus
                        value={editing.title}
                        onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                        onKeyDown={(e) => e.key === "Enter" && saveEdit()}
                        maxLength={200}
                        placeholder={t("Task title", "任务标题")}
                      />
                      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                        <select className="nselect" value={editing.track} onChange={(e) => setEditing({ ...editing, track: e.target.value as TrackKey })}>
                          {TRACK_KEYS.map((k) => (
                            <option key={k} value={k}>{TRACK_META[k].short}</option>
                          ))}
                        </select>
                        <button
                          className="nbtn"
                          style={editing.priority === 0 ? { color: "var(--n-accent)", borderColor: "var(--n-accent)" } : {}}
                          onClick={() => setEditing({ ...editing, priority: (editing.priority + 1) % 3 })}
                        >
                          {PRIORITY_LABEL[editing.priority]}
                        </button>
                        <input className="ninput" type="date" value={editing.dueDate} onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })} aria-label={t("Due date", "截止日期")} />
                        <button className="nbtn nbtn-accent" onClick={saveEdit} disabled={update.isPending}>{t("Save", "保存")}</button>
                        <button className="nbtn" onClick={() => setEditing(null)}>{t("Cancel", "取消")}</button>
                      </div>
                    </div>
                  );
                }
                return (
                  <div key={item.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 2px", borderBottom: "1px solid #F1F2F4" }}>
                    <button
                      onClick={() => toggle.mutate({ id: item.id, done: !item.done, day: today })}
                      aria-label={item.done ? t("Mark incomplete", "标记未完成") : t("Mark complete", "标记完成")}
                      style={{
                        width: 15, height: 15, flex: "none", cursor: "pointer",
                        border: `1.5px solid ${item.done ? "var(--n-accent)" : "var(--n-dim)"}`,
                        borderRadius: 4,
                        background: item.done ? "var(--n-accent)" : "transparent",
                        display: "grid", placeItems: "center", padding: 0,
                      }}
                    >
                      {item.done && <i style={{ width: 6, height: 6, background: "#fff", borderRadius: 1 }} />}
                    </button>
                    <span
                      style={{
                        flex: 1, fontSize: 13, lineHeight: 1.5, minWidth: 0,
                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                        color: item.done ? "var(--n-faint)" : "var(--n-text)",
                        textDecoration: item.done ? "line-through" : "none",
                      }}
                      title={item.title}
                    >
                      {item.title}
                    </span>
                    {item.link && (
                      <a className="nicon" href={item.link} target="_blank" rel="noreferrer" title={t("Open link", "打开关联文档")} style={{ textDecoration: "none" }}>
                        ↗
                      </a>
                    )}
                    <span
                      className="font-dot"
                      style={{
                        fontSize: 11, flex: "none",
                        color: item.priority === 0 ? "var(--n-accent)" : "var(--n-dim)",
                      }}
                    >
                      {PRIORITY_LABEL[item.priority]}
                    </span>
                    {item.dueDate && (
                      <span style={{ fontSize: 11, flex: "none", color: overdue ? "var(--n-accent)" : "var(--n-faint)" }}>
                        {overdue ? t(`-${diffDays(item.dueDate, today)}d`, `超期 ${diffDays(item.dueDate, today)}d`) : item.dueDate === today ? t("Today", "今天") : item.dueDate.slice(5).replace("-", ".")}
                      </span>
                    )}
                    <button className="nicon" onClick={() => startEdit(item)} aria-label={t("Edit task", "编辑任务")} title={t("Edit", "编辑")}>✎</button>
                    <button className="nicon" onClick={() => remove.mutate({ id: item.id })} aria-label={t("Delete task", "删除任务")}>×</button>
                  </div>
                );
              })}
            </div>
          );
        })}
        {(tasks ?? []).length === 0 && (
          <div className="nlabel" style={{ textAlign: "center", padding: "24px 0" }}>
            {tab === "cur" ? t("— No tasks this week —", "— 本周暂无任务 —") : t("— No tasks next week —", "— 下周暂无任务 —")}
          </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 6, marginTop: 10, flex: "none", flexWrap: "wrap" }}>
        <input
          className="ninput"
          style={{ flex: 1, minWidth: 140 }}
          placeholder={tab === "cur" ? t("Add to this week, Enter to save…", "添加到本周，回车保存…") : t("Add to next week, Enter to save…", "添加到下周，回车保存…")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          maxLength={200}
        />
        <select className="nselect" value={track} onChange={(e) => setTrack(e.target.value as TrackKey)} aria-label={t("Track", "业务线")}>
          {TRACK_KEYS.map((k) => (
            <option key={k} value={k}>{TRACK_META[k].short}</option>
          ))}
        </select>
        <button
          className="nbtn"
          style={priority === 0 ? { color: "var(--n-accent)", borderColor: "var(--n-accent)" } : {}}
          onClick={() => setPriority((priority + 1) % 3)}
          title={t("Cycle priority", "点击切换优先级")}
        >
          {PRIORITY_LABEL[priority]}
        </button>
        <input className="ninput" type="date" value={due} onChange={(e) => setDue(e.target.value)} style={{ width: 126 }} aria-label={t("Due date", "截止日期")} />
        <button className="nbtn nbtn-accent" onClick={submit} disabled={create.isPending}>＋</button>
      </div>
    </>
  );
}
