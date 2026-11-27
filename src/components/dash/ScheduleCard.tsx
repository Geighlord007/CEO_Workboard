import { useMemo } from "react";
import { trpc } from "@/providers/trpc";
import { useNow } from "@/hooks/useNow";
import { useTip } from "./Tooltip";
import { useLocale } from "@/hooks/useLocale";
import {
  addDays,
  dayFmt,
  minToHHMM,
  mondayOf,
  pad2,
  todayStr,
  WEEKDAYS_CN,
} from "@/lib/dates";

const BLOCKS_ZH = ["上午", "下午", "晚间"];
const BLOCKS_EN = ["AM", "PM", "Eve"];
const WEEKDAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const BLOCKS = [
  { from: 6 * 60, to: 12 * 60 },
  { from: 12 * 60, to: 18 * 60 },
  { from: 18 * 60, to: 24 * 60 },
];

export function ScheduleCard({ compact }: { compact: boolean }) {
  const { isEn, t } = useLocale();
  const weekdays = isEn ? WEEKDAYS_EN : WEEKDAYS_CN;
  const blockLabels = isEn ? BLOCKS_EN : BLOCKS_ZH;
  const now = useNow(30_000);
  const tip = useTip();
  const { data: events } = trpc.event.list.useQuery();
  const { data: datedTasks } = trpc.task.listDated.useQuery();

  const today = todayStr();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const todayTasks = useMemo(
    () => (datedTasks ?? []).filter((t) => t.dueDate === today),
    [datedTasks, today],
  );

  const todays = useMemo(
    () =>
      (events ?? [])
        .filter((e) => e.date === today)
        .sort((a, b) => (a.startMin ?? -1) - (b.startMin ?? -1)),
    [events, today],
  );

  const ongoing = todays.find(
    (e) => e.startMin != null && e.endMin != null && e.startMin <= nowMin && nowMin < e.endMin,
  );
  const next = todays.find((e) => e.startMin != null && e.startMin > nowMin);

  // 本周点阵概览：7 天 × 3 时段
  const mon = mondayOf(now);
  const weekDays = Array.from({ length: 7 }, (_, i) => dayFmt(addDays(mon, i)));
  const weekMap = useMemo(() => {
    const m = new Map<string, boolean[]>();
    for (const d of weekDays) m.set(d, [false, false, false]);
    for (const e of events ?? []) {
      const row = m.get(e.date);
      if (!row) continue;
      if (e.startMin == null) {
        row[0] = row[1] = row[2] = true; // 全天事项占满三格
      } else {
        const bi = BLOCKS.findIndex((b) => e.startMin! >= b.from && e.startMin! < b.to);
        if (bi >= 0) row[bi] = true;
      }
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);

  const eventsOn = (d: string, bi: number) =>
    (events ?? []).filter((e) => {
      if (e.date !== d) return false;
      if (e.startMin == null) return true;
      return e.startMin >= BLOCKS[bi].from && e.startMin < BLOCKS[bi].to;
    });

  return (
    <>
      {/* 状态行 */}
      <div style={{ fontSize: 12 }}>
        {ongoing ? (
          <span style={{ color: "var(--n-accent)", fontWeight: 500 }}>
            ● {t("Now", "进行中")} · {ongoing.title} · {ongoing.endMin! - nowMin}m {t("left", "剩")}
          </span>
        ) : next ? (
          <span style={{ color: "var(--n-dim)" }}>
            ○ {t("Next", "下一场")} {minToHHMM(next.startMin!)} · {next.title}
          </span>
        ) : (
          <span style={{ color: "var(--n-faint)" }}>
            — {todays.length > 0
              ? t("Done for today", "今日安排已结束")
              : todayTasks.length > 0
                ? t(`No events today · ${todayTasks.length} tasks due`, `今日无会议日程 · ${todayTasks.length} 条任务到期`)
                : t("No schedule today", "今日无日程")} —
          </span>
        )}
      </div>

      {/* 今日时间线 */}
      <div className="ndim-list" style={{ marginTop: 8, flex: 1, minHeight: 0, overflow: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
        {todays.length === 0 && todayTasks.length === 0 && (
          <div className="nlabel" style={{ margin: "auto" }}>— FREE DAY —</div>
        )}
        {todayTasks.map((item) => (
          <div
            key={`t${item.id}`}
            style={{
              display: "flex", alignItems: "baseline", gap: 8, padding: "5px 8px", borderRadius: 6,
              borderLeft: `2px solid ${item.done ? "var(--n-lv1)" : "#3b82f6"}`,
              opacity: item.done ? 0.45 : 1,
            }}
          >
            <span className="font-dot" style={{ fontSize: 11.5, flex: "none", width: 76, color: item.done ? "var(--n-faint)" : "#3b82f6" }}>
              {t("Task", "任务")}
            </span>
            <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12.5, textDecoration: item.done ? "line-through" : "none", color: item.done ? "var(--n-faint)" : "var(--n-text)" }}>
              {item.title}
            </span>
          </div>
        ))}
        {todays.map((e) => {
          const isOn = ongoing?.id === e.id;
          const past = e.endMin != null && e.endMin <= nowMin;
          return (
            <div
              key={e.id}
              style={{
                display: "flex", alignItems: "baseline", gap: 8, padding: "5px 8px", borderRadius: 6,
                background: isOn ? "var(--n-card2)" : "transparent",
                borderLeft: `2px solid ${isOn ? "var(--n-accent)" : past ? "var(--n-lv1)" : "var(--n-dim)"}`,
                opacity: past ? 0.45 : 1,
              }}
            >
              <span className="font-dot" style={{ fontSize: 11.5, flex: "none", width: 76, color: isOn ? "var(--n-accent)" : "var(--n-dim)" }}>
                {e.startMin != null ? `${minToHHMM(e.startMin)}–${e.endMin != null ? minToHHMM(e.endMin) : "…"}` : t("All day", "全天")}
              </span>
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12.5, color: isOn ? "var(--n-accent)" : "var(--n-text)" }}>
                {e.title}
                {isOn && <span style={{ marginLeft: 6, fontSize: 11 }}>{e.endMin! - nowMin}′</span>}
              </span>
              {e.location && (
                <span style={{ color: "var(--n-faint)", fontSize: 11, flex: "none" }}>{e.location}</span>
              )}
            </div>
          );
        })}
      </div>

      {!compact && (
        <div style={{ marginTop: 10, borderTop: "1px solid #F1F2F4", paddingTop: 8 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
            {weekDays.map((d, di) => (
              <div key={d} className="nlabel" style={{ textAlign: "center", fontSize: 10, color: d === today ? "var(--n-accent)" : "var(--n-faint)" }}>
                {weekdays[di]} {pad2(Number(d.slice(8)))}
              </div>
            ))}
            {weekDays.map((d) =>
              BLOCKS.map((_, bi) => {
                const filled = weekMap.get(d)?.[bi];
                const evs = eventsOn(d, bi);
                return (
                  <i
                    key={`${d}-${bi}`}
                    onMouseEnter={(e) =>
                      evs.length > 0 &&
                      tip.show(
                        { title: `${d.slice(5)} ${blockLabels[bi]}`, lines: evs.map((x) => x.title) },
                        e.clientX,
                        e.clientY,
                      )
                    }
                    onMouseMove={(e) => tip.move(e.clientX, e.clientY)}
                    onMouseLeave={tip.hide}
                    style={{
                      height: 8,
                      borderRadius: 1.5,
                      border: `1px solid ${d === today ? "var(--n-accent)" : "var(--n-border-soft)"}`,
                      background: filled ? (d === today ? "var(--n-accent)" : "var(--n-lv2)") : "transparent",
                      cursor: evs.length ? "default" : undefined,
                    }}
                  />
                );
              }),
            )}
          </div>
        </div>
      )}
    </>
  );
}
