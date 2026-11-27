import { useMemo, useState } from "react";
import { trpc } from "@/providers/trpc";
import {
  dayFmt,
  diffDays,
  minToHHMM,
  pad2,
  parseDay,
  todayStr,
  WEEKDAYS_CN,
} from "@/lib/dates";
import { eventKindLabel, useLocale } from "@/hooks/useLocale";

const WEEKDAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const SEL_KEY = "wtc-seldate";

export function CalendarCard({ compact, isAdmin = true }: { compact: boolean; isAdmin?: boolean }) {
  const { locale, isEn, t } = useLocale();
  const weekdays = isEn ? WEEKDAYS_EN : WEEKDAYS_CN;
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [sel, setSel] = useState<string>(() => {
    try {
      return localStorage.getItem(SEL_KEY) || todayStr();
    } catch {
      return todayStr();
    }
  });
  const [adding, setAdding] = useState(false);
  const [evTitle, setEvTitle] = useState("");
  const [evKind, setEvKind] = useState<"meeting" | "milestone" | "deadline" | "trip" | "other">("meeting");
  const [evStart, setEvStart] = useState("");
  const [evEnd, setEvEnd] = useState("");
  const [confirmDelId, setConfirmDelId] = useState<number | null>(null);

  const utils = trpc.useUtils();
  const refreshEvents = () => {
    void utils.event.list.invalidate();
    void utils.ai.briefing.invalidate();
  };
  const createEv = trpc.event.create.useMutation({
    onSuccess: () => {
      refreshEvents();
      setEvTitle("");
      setEvStart("");
      setEvEnd("");
      setAdding(false);
    },
  });
  const removeEv = trpc.event.remove.useMutation({
    onSuccess: () => {
      refreshEvents();
      setConfirmDelId(null);
    },
  });

  const { data: events } = trpc.event.list.useQuery();
  const { data: ms } = trpc.milestone.list.useQuery();
  const { data: datedTasks } = trpc.task.listDated.useQuery();

  const byDate = useMemo(() => {
    const map = new Map<string, typeof events>();
    for (const e of events ?? []) {
      const arr = map.get(e.date) ?? [];
      arr.push(e);
      map.set(e.date, arr);
    }
    return map;
  }, [events]);

  const taskByDate = useMemo(() => {
    const map = new Map<string, typeof datedTasks>();
    for (const t of datedTasks ?? []) {
      if (!t.dueDate) continue;
      const arr = map.get(t.dueDate) ?? [];
      arr.push(t);
      map.set(t.dueDate, arr);
    }
    return map;
  }, [datedTasks]);

  const pick = (d: string) => {
    setSel(d);
    try {
      localStorage.setItem(SEL_KEY, d);
    } catch {
      /* ignore */
    }
  };

  const nav = (dir: number) =>
    setYm(({ y, m }) => {
      const nm = m + dir;
      return { y: y + Math.floor(nm / 12), m: ((nm % 12) + 12) % 12 };
    });

  // 月历矩阵（周一开头）
  const first = new Date(ym.y, ym.m, 1);
  const offset = (first.getDay() + 6) % 7;
  const dim = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array<null>(offset).fill(null),
    ...Array.from({ length: dim }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const today = todayStr();
  const selEvents = byDate.get(sel) ?? [];
  const selTasks = taskByDate.get(sel) ?? [];
  const nextMilestone = (ms ?? []).find((m) => diffDays(sel, m.targetDate) >= 0);

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span className="font-dot" style={{ fontSize: 14 }}>
          {ym.y}.{pad2(ym.m + 1)}
        </span>
        <span>
          <button className="nicon" onClick={() => nav(-1)} aria-label={t("Previous month", "上一月")}>◀</button>
          <button className="nicon" onClick={() => nav(1)} aria-label={t("Next month", "下一月")}>▶</button>
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, 1fr)",
          gap: 3,
          marginTop: 8,
          flex: compact ? undefined : 1,
          alignContent: "start",
        }}
      >
        {weekdays.map((w) => (
          <div key={w} className="nlabel" style={{ textAlign: "center", fontSize: 10 }}>
            {w}
          </div>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <div key={i} />;
          const ds = dayFmt(new Date(ym.y, ym.m, d));
          const evs = byDate.get(ds);
          const ts = taskByDate.get(ds);
          const isToday = ds === today;
          const isSel = ds === sel;
          return (
            <button
              key={i}
              onClick={() => pick(ds)}
              style={{
                border: "none",
                background: isToday ? "var(--n-accent)" : isSel ? "var(--n-card2)" : "transparent",
                color: isToday ? "#fff" : "var(--n-text)",
                borderRadius: 6,
                padding: "4px 0",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 2,
                outline: isSel && !isToday ? "1px solid var(--n-dim)" : "none",
                font: "inherit",
                fontSize: 11.5,
                lineHeight: 1.2,
              }}
              aria-label={`${ds}${evs ? ` (${evs.length})` : ""}`}
            >
              <span>{d}</span>
              <span style={{ display: "flex", gap: 1.5, height: 3, alignItems: "center" }}>
                {evs?.slice(0, 3).map((_, j) => (
                  <i key={`e${j}`} style={{ width: 3, height: 3, borderRadius: 1, background: isToday ? "#fff" : "var(--n-accent)" }} />
                ))}
                {ts && ts.length > 0 && (
                  <i style={{ width: 3, height: 3, borderRadius: 0.5, background: isToday ? "#fff" : "#3b82f6" }} />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* 选中日期详情：当日事项 + 距最近目标日天数 */}
      <div style={{ marginTop: 10, borderTop: "1px solid #F1F2F4", paddingTop: 8, minHeight: 0, overflow: "auto", flex: compact ? 1 : undefined }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <span className="nlabel">
            {sel.slice(5).replace("-", ".")} · {isEn ? weekdays[(parseDay(sel).getDay() + 6) % 7] : `周${weekdays[(parseDay(sel).getDay() + 6) % 7]}`}
          </span>
          {nextMilestone && (
            <span className="nlabel">
              {nextMilestone.title}{" "}
              <b className="font-dot" style={{ color: "var(--n-accent)", fontSize: 12 }}>
                {diffDays(sel, nextMilestone.targetDate)}d
              </b>
            </span>
          )}
        </div>
        <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 4 }}>
          {selEvents.length === 0 && selTasks.length === 0 && (
            <span style={{ color: "var(--n-faint)", fontSize: 12 }}>{t("— No events —", "— 无事项 —")}</span>
          )}
          {selEvents.map((e) => (
            <div key={e.id} style={{ display: "flex", gap: 6, fontSize: 12, alignItems: "center" }}>
              <span style={{ color: "var(--n-dim)", flex: "none", width: 52 }}>
                {e.startMin != null ? minToHHMM(e.startMin) : t("All day", "全天")}
              </span>
              <span style={{ color: "var(--n-faint)", flex: "none" }}>
                [{eventKindLabel(e.kind, locale)}]
              </span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>{e.title}</span>
              {isAdmin && (
                confirmDelId === e.id ? (
                  <button className="nbtn" style={{ padding: "1px 6px", fontSize: 10, color: "#D64545", borderColor: "#F5C2C2" }} onClick={() => removeEv.mutate({ id: e.id })}>{t("Delete?", "确认删")}</button>
                ) : (
                  <button className="nicon nicon-danger" style={{ fontSize: 11, opacity: 0.75 }} title={t("Delete event", "删除日程")} onClick={() => setConfirmDelId(e.id)}>×</button>
                )
              )}
            </div>
          ))}
          {selTasks.map((item) => (
            <div key={`t${item.id}`} style={{ display: "flex", gap: 6, fontSize: 12, alignItems: "baseline" }}>
              <span style={{ color: "#3b82f6", flex: "none", width: 52 }}>{t("Task", "任务")}</span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, textDecoration: item.done ? "line-through" : "none", color: item.done ? "var(--n-faint)" : "var(--n-text)" }}>
                {item.title}
              </span>
              {item.done && <span style={{ color: "var(--n-faint)", flex: "none" }}>✓</span>}
            </div>
          ))}
        </div>
        <div style={{ marginTop: 8 }}>
          {!adding ? (
            <button className="nbtn" style={{ fontSize: 11, padding: "4px 10px" }} onClick={() => setAdding(true)}>＋ {t(`Add event on ${sel.slice(5)}`, `在 ${sel.slice(5)} 记日程`)}</button>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", padding: 8, borderRadius: 10, background: "var(--n-card2)" }}>
              <input className="ninput" style={{ flex: 1, minWidth: 140, background: "#FFFFFF" }} placeholder={t(`Event on ${sel.slice(5)}…`, `输入 ${sel.slice(5)} 日程标题…`)} value={evTitle} onChange={(e) => setEvTitle(e.target.value)} />
              <select className="nselect" style={{ width: 94, background: "#FFFFFF" }} value={evKind} onChange={(e) => setEvKind(e.target.value as typeof evKind)}>
                <option value="meeting">{t("Meeting", "会议")}</option>
                <option value="deadline">{t("Deadline", "截止")}</option>
                <option value="trip">{t("Trip", "出行")}</option>
                <option value="milestone">{t("Milestone", "节点")}</option>
                <option value="other">{t("Other", "其他")}</option>
              </select>
              <input type="time" className="ninput" style={{ width: 94, background: "#FFFFFF" }} value={evStart} onChange={(e) => setEvStart(e.target.value)} title={t("Start time (optional)", "开始时间（可选）")} />
              <input type="time" className="ninput" style={{ width: 94, background: "#FFFFFF" }} value={evEnd} onChange={(e) => setEvEnd(e.target.value)} title={t("End time (optional)", "结束时间（可选）")} />
              <button
                className="nbtn nbtn-accent"
                disabled={!evTitle.trim() || createEv.isPending}
                onClick={() => {
                  const toMin = (hhmm: string) => {
                    if (!hhmm || !hhmm.includes(":")) return null;
                    const [h, m] = hhmm.split(":").map(Number);
                    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
                  };
                  createEv.mutate({ date: sel, title: evTitle.trim(), kind: evKind, startMin: toMin(evStart), endMin: toMin(evEnd) });
                }}
              >
                {t("Save", "保存")}
              </button>
              <button className="nbtn" onClick={() => setAdding(false)}>{t("Cancel", "取消")}</button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
