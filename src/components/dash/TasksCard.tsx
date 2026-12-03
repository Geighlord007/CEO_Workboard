import { useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { diffDays, thisMondayStr, nextMondayStr, todayStr } from "@/lib/dates";
import { trackLabel, useLocale } from "@/hooks/useLocale";
import {
  MOLECULE_KEYS,
  MOLECULE_META,
  PRIORITY_LABEL,
  SUB_TRACK_LABEL,
  SUB_TRACK_OPTIONS,
  TASK_TRACK_KEYS,
  TRACK_META,
  normalizeTrack,
  type MoleculeKey,
  type TaskTrackKey,
} from "@contracts/dash";

/** 周任务：按业务线分组，支持新增/删除/勾选完成；可切到下周计划 */
export function TasksCard({ compact }: { compact: boolean }) {
  const { locale, t } = useLocale();
  const utils = trpc.useUtils();
  const [tab, setTab] = useState<"cur" | "next">("cur");
  const weekOf = tab === "cur" ? thisMondayStr() : nextMondayStr();

  const { data: tasks } = trpc.task.listWeek.useQuery({ weekOf });
  const { data: briefing } = trpc.ai.briefing.useQuery(undefined, { staleTime: 60_000 });
  const [showPastOverdue, setShowPastOverdue] = useState(true);
  const invalidate = () => {
    void utils.task.listWeek.invalidate();
    void utils.task.counts.invalidate();
    void utils.task.listDated.invalidate();
    void utils.ai.briefing.invalidate();
  };
  const toggle = trpc.task.toggle.useMutation({ onSuccess: invalidate });
  const create = trpc.task.create.useMutation({ onSuccess: invalidate });
  const update = trpc.task.update.useMutation({ onSuccess: invalidate });
  const reschedule = trpc.task.reschedule.useMutation({ onSuccess: invalidate });
  const remove = trpc.task.remove.useMutation({ onSuccess: invalidate });
  const completeRegMat = trpc.crm.compliance.material.update.useMutation({
    onSuccess: () => {
      void utils.crm.compliance.list.invalidate();
      void utils.ai.briefing.invalidate();
    },
  });

  // 新增表单状态
  const [title, setTitle] = useState("");
  const [track, setTrack] = useState<TaskTrackKey>("process_dev");
  const [molecule, setMolecule] = useState<MoleculeKey | "">("");
  const [subTrack, setSubTrack] = useState("");
  const [partnerName, setPartnerName] = useState("");
  const [docLink, setDocLink] = useState("");
  const [priority, setPriority] = useState(1);
  const [due, setDue] = useState("");

  // 编辑状态
  const [editing, setEditing] = useState<null | {
    id: number;
    title: string;
    track: TaskTrackKey;
    molecule: MoleculeKey | "";
    subTrack: string;
    partnerName: string;
    link: string;
    priority: number;
    dueDate: string;
  }>(null);

  const startEdit = (t: {
    id: number;
    title: string;
    track: string;
    molecule?: string | null;
    subTrack?: string | null;
    partnerName?: string | null;
    link?: string | null;
    priority: number;
    dueDate: string | null;
  }) =>
    setEditing({
      id: t.id,
      title: t.title,
      track: normalizeTrack(t.track),
      molecule: (t.molecule as MoleculeKey) ?? "",
      subTrack: t.subTrack ?? "",
      partnerName: t.partnerName ?? "",
      link: t.link ?? "",
      priority: t.priority,
      dueDate: t.dueDate ?? "",
    });

  const saveEdit = () => {
    if (!editing || !editing.title.trim()) return;
    update.mutate({
      id: editing.id,
      title: editing.title.trim(),
      track: editing.track,
      molecule: editing.molecule || null,
      subTrack: editing.subTrack || null,
      partnerName: editing.partnerName.trim() || null,
      link: editing.link.trim() || null,
      priority: editing.priority,
      dueDate: editing.dueDate || null,
    });
    setEditing(null);
  };

  const submit = () => {
    const v = title.trim();
    if (!v || create.isPending) return;
    create.mutate({
      title: v,
      track,
      molecule: molecule || null,
      subTrack: subTrack || null,
      partnerName: partnerName.trim() || null,
      link: docLink.trim() || null,
      priority,
      dueDate: due || null,
      weekOf,
    });
    setTitle("");
    setPartnerName("");
    setDocLink("");
    setDue("");
  };

  const today = todayStr();
  const pastOverdue = (briefing?.overdueTasks ?? []).filter((t) => t.weekOf !== weekOf);

  return (
    <>
      {pastOverdue.length > 0 && tab === "cur" && (
        <div style={{ marginBottom: 10, padding: "8px 10px", borderRadius: 10, background: "#FDECEC", flex: "none" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, fontWeight: 600, color: "#D64545" }}>
            <span>{t(`Past Overdue (${pastOverdue.length})`, `历史未结转逾期任务 (${pastOverdue.length})`)}</span>
            <button className="nbtn" style={{ fontSize: 11, padding: "2px 8px", background: "#fff" }} onClick={() => setShowPastOverdue((v) => !v)}>
              {showPastOverdue ? t("Hide", "收起") : t("Show", "展开")}
            </button>
          </div>
          {showPastOverdue && (
            <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 6 }}>
              {pastOverdue.slice(0, 8).map((ov) => (
                <div key={`ov-${ov.id}`} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#1F2128" }}>
                    {ov.title} <span style={{ color: "#D64545", fontSize: 11 }}>({ov.dueDate})</span>
                  </span>
                  <button className="nbtn" style={{ fontSize: 11, padding: "2px 7px", background: "#fff" }} onClick={() => reschedule.mutate({ id: ov.id, weekOf: thisMondayStr(), dueDate: today })}>
                    移至本周
                  </button>
                  <button className="nbtn" style={{ fontSize: 11, padding: "2px 7px", background: "#fff", color: "#138A53" }} onClick={() => toggle.mutate({ id: ov.id, done: true, day: today })}>
                    ✓
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {(briefing?.upcomingMaterials?.length ?? 0) > 0 && tab === "cur" && (
        <div style={{ marginBottom: 10, padding: "8px 10px", borderRadius: 10, background: "#F3EEFF", flex: "none" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, fontWeight: 600, color: "#7C3AED", marginBottom: 6 }}>
            <span>近期法规时间节点 ({briefing!.upcomingMaterials.length})</span>
            <Link to="/crm?mod=compliance" style={{ fontSize: 11, color: "#7C3AED", textDecoration: "none", background: "#fff", padding: "2px 8px", borderRadius: 999 }}>
              法规申报 ↗
            </Link>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {briefing!.upcomingMaterials.slice(0, 6).map((m) => (
              <div key={`regm-${m.id}`} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                {m.molecule && (
                  <span style={{ fontSize: 10.5, fontWeight: 700, padding: "1px 6px", borderRadius: 999, background: "#fff", color: "#7C3AED", flex: "none" }}>
                    {m.molecule}
                  </span>
                )}
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#1F2128" }} title={`${m.complianceTitle} · ${m.title}`}>
                  {m.title}
                </span>
                {m.dueDate && (
                  <span style={{ fontSize: 11, fontWeight: 600, color: m.isOverdue ? "#D64545" : "#6F767E", flex: "none" }}>
                    {m.isOverdue ? `逾 ${m.dueDate}` : m.dueDate}
                  </span>
                )}
                <button
                  className="nbtn"
                  style={{ fontSize: 11, padding: "2px 7px", background: "#fff", color: "#138A53", flex: "none" }}
                  onClick={() => completeRegMat.mutate({ id: m.id, patch: { status: "done" } })}
                  title="标记该法规步骤已完成"
                >
                  ✓
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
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

      <div className="ndim-list" style={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden" }}>
        {TASK_TRACK_KEYS.map((tk) => {
          const list = (tasks ?? []).filter((item) => normalizeTrack(item.track) === tk);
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
                  const editSubs = SUB_TRACK_OPTIONS[editing.track] ?? [];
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
                        <select className="nselect" value={editing.track} onChange={(e) => setEditing({ ...editing, track: e.target.value as TaskTrackKey, subTrack: "" })}>
                          {TASK_TRACK_KEYS.map((k) => (
                            <option key={k} value={k}>{TRACK_META[k].en}</option>
                          ))}
                        </select>
                        <select className="nselect" value={editing.molecule} onChange={(e) => setEditing({ ...editing, molecule: e.target.value as MoleculeKey | "" })}>
                          <option value="">{t("Molecule", "分子(可选)")}</option>
                          {MOLECULE_KEYS.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                        {editSubs.length > 0 && (
                          <select className="nselect" value={editing.subTrack} onChange={(e) => setEditing({ ...editing, subTrack: e.target.value })}>
                            <option value="">{t("Stage / Type", "阶段/子类(可选)")}</option>
                            {editSubs.map((s) => <option key={s.value} value={s.value}>{locale === "en" ? s.en : s.zh}</option>)}
                          </select>
                        )}
                        {(editing.track === "process_dev" || editing.track === "product_dev") && (
                          <input className="ninput" style={{ width: 130 }} placeholder="CMO/检测公司" value={editing.partnerName} onChange={(e) => setEditing({ ...editing, partnerName: e.target.value })} />
                        )}
                        <input className="ninput" style={{ flex: 1, minWidth: 140 }} placeholder="云盘/文档链接（可选）" value={editing.link} onChange={(e) => setEditing({ ...editing, link: e.target.value })} />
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
                  <div key={item.id} className="wb-task-row">
                    <button
                      onClick={() => toggle.mutate({ id: item.id, done: !item.done, day: today })}
                      aria-label={item.done ? t("Mark incomplete", "标记未完成") : t("Mark complete", "标记完成")}
                      style={{
                        width: 15, height: 15, flex: "none", cursor: "pointer", marginTop: 3,
                        border: `1.5px solid ${item.done ? "var(--n-accent)" : "var(--n-dim)"}`,
                        borderRadius: 4,
                        background: item.done ? "var(--n-accent)" : "transparent",
                        display: "grid", placeItems: "center", padding: 0,
                      }}
                    >
                      {item.done && <i style={{ width: 6, height: 6, background: "#fff", borderRadius: 1 }} />}
                    </button>
                    <div className="wb-task-body">
                      <span
                        className="wb-task-title"
                        style={{
                          color: item.done ? "var(--n-faint)" : "var(--n-text)",
                          textDecoration: item.done ? "line-through" : "none",
                        }}
                        title={item.title}
                      >
                        {item.title}
                      </span>
                      <div className="wb-task-meta">
                        {item.molecule && MOLECULE_META[item.molecule as MoleculeKey] && (
                          <span style={{ fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 999, background: MOLECULE_META[item.molecule as MoleculeKey].bg, color: MOLECULE_META[item.molecule as MoleculeKey].color }}>
                            {item.molecule}
                          </span>
                        )}
                        {item.subTrack && SUB_TRACK_LABEL[item.subTrack] && (
                          <span style={{ fontSize: 10.5, padding: "1px 7px", borderRadius: 999, background: "#F5F6F8", color: "#6F767E" }}>
                            {locale === "en" ? SUB_TRACK_LABEL[item.subTrack].en : SUB_TRACK_LABEL[item.subTrack].zh}
                          </span>
                        )}
                        {item.partnerName && (
                          <span style={{ fontSize: 10.5, padding: "1px 7px", borderRadius: 999, background: "#FEF4E6", color: "#B56A00", fontWeight: 500 }}>
                            {item.partnerName}
                          </span>
                        )}
                        {item.link && (
                          <a href={item.link} target="_blank" rel="noreferrer" title={t("Open Drive/Doc", "打开云盘报告/文档")} style={{ fontSize: 11, color: "#4B57E8", textDecoration: "none", fontWeight: 500 }}>
                            云盘 ↗
                          </a>
                        )}
                        <span className="font-dot" style={{ fontSize: 11, color: item.priority === 0 ? "var(--n-accent)" : "var(--n-dim)" }}>
                          {PRIORITY_LABEL[item.priority]}
                        </span>
                        {item.dueDate && (
                          <span style={{ fontSize: 11, color: overdue ? "var(--n-accent)" : "var(--n-faint)" }}>
                            {overdue ? t(`-${diffDays(item.dueDate, today)}d`, `超期 ${diffDays(item.dueDate, today)}d`) : item.dueDate === today ? t("Today", "今天") : item.dueDate.slice(5).replace("-", ".")}
                          </span>
                        )}
                        <button className="nicon" onClick={() => startEdit(item)} aria-label={t("Edit task", "编辑任务")} title={t("Edit", "编辑")}>✎</button>
                        <button className="nicon" onClick={() => remove.mutate({ id: item.id })} aria-label={t("Delete task", "删除任务")}>×</button>
                      </div>
                    </div>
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
        <select className="nselect" value={track} onChange={(e) => { setTrack(e.target.value as TaskTrackKey); setSubTrack(""); }} aria-label={t("Track", "业务线")}>
          {TASK_TRACK_KEYS.map((k) => (
            <option key={k} value={k}>{TRACK_META[k].en}</option>
          ))}
        </select>
        <select className="nselect" value={molecule} onChange={(e) => setMolecule(e.target.value as MoleculeKey | "")} aria-label={t("Molecule", "分子")}>
          <option value="">{t("Molecule", "分子(可选)")}</option>
          {MOLECULE_KEYS.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        {(SUB_TRACK_OPTIONS[track] ?? []).length > 0 && (
          <select className="nselect" value={subTrack} onChange={(e) => setSubTrack(e.target.value)} aria-label={t("Stage / Type", "阶段/子类")}>
            <option value="">{t("Stage / Type", "阶段/子类(可选)")}</option>
            {(SUB_TRACK_OPTIONS[track] ?? []).map((s) => <option key={s.value} value={s.value}>{locale === "en" ? s.en : s.zh}</option>)}
          </select>
        )}
        {(track === "process_dev" || track === "product_dev") && (
          <input
            className="ninput"
            style={{ width: 132 }}
            placeholder="CMO / 检测公司"
            value={partnerName}
            onChange={(e) => setPartnerName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
        )}
        {track === "market_research" && (
          <input
            className="ninput"
            style={{ width: 168 }}
            placeholder="云盘报告链接（可选）"
            value={docLink}
            onChange={(e) => setDocLink(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
        )}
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
