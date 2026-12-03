import { useEffect, useRef, useState, type ReactNode } from "react";
import { GripHorizontal, RotateCcw } from "lucide-react";

export type OverviewCardId =
  | "pipeline"
  | "execution"
  | "workstream"
  | "molecule"
  | "investors"
  | "suppliers"
  | "stages"
  | "action_hub"
  | "links";

export interface OverviewCardDef {
  id: OverviewCardId;
  title: string;
  defaultSpan: number;
  minSpan?: number;
  render: () => ReactNode;
}

interface LayoutState {
  order: OverviewCardId[];
  spans: Partial<Record<OverviewCardId, number>>;
  heights: Partial<Record<OverviewCardId, number>>;
}

const STORAGE_KEY = "wb_overview_layout_v2";
const ALLOWED_SPANS = [4, 5, 6, 7, 8, 12];

function defaultLayout(defs: OverviewCardDef[]): LayoutState {
  const spans: Partial<Record<OverviewCardId, number>> = {};
  for (const d of defs) spans[d.id] = d.defaultSpan;
  return { order: defs.map((d) => d.id), spans, heights: {} };
}

function loadLayout(defs: OverviewCardDef[]): LayoutState {
  const base = defaultLayout(defs);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<LayoutState>;
    const validIds = new Set(defs.map((d) => d.id));
    const seen = new Set<OverviewCardId>();
    const order: OverviewCardId[] = [];
    for (const id of parsed.order ?? []) {
      if (validIds.has(id) && !seen.has(id)) {
        order.push(id);
        seen.add(id);
      }
    }
    for (const d of defs) {
      if (!seen.has(d.id)) order.push(d.id);
    }
    const spans = { ...base.spans };
    for (const d of defs) {
      const s = parsed.spans?.[d.id];
      if (typeof s === "number" && s >= (d.minSpan ?? 4) && s <= 12) spans[d.id] = s;
    }
    const heights: Partial<Record<OverviewCardId, number>> = {};
    for (const d of defs) {
      const h = parsed.heights?.[d.id];
      if (typeof h === "number" && h >= 180 && h <= 1200) heights[d.id] = h;
    }
    return { order, spans, heights };
  } catch {
    return base;
  }
}

function snapSpan(rawCols: number, minSpan: number): number {
  const clamped = Math.max(minSpan, Math.min(12, rawCols));
  let best = ALLOWED_SPANS.find((s) => s >= minSpan) ?? 4;
  let dist = Infinity;
  for (const s of ALLOWED_SPANS) {
    if (s < minSpan) continue;
    const d = Math.abs(s - clamped);
    if (d < dist) {
      dist = d;
      best = s;
    }
  }
  return best;
}

function spanLabel(span: number): string {
  if (span === 12) return "全宽 12/12";
  if (span === 8) return "2/3 宽 8/12";
  if (span === 6) return "半宽 6/12";
  if (span === 4) return "1/3 宽 4/12";
  return `宽 ${span}/12`;
}

export function OverviewBoardGrid({ cards }: { cards: OverviewCardDef[] }) {
  const [layout, setLayout] = useState<LayoutState>(() => loadLayout(cards));
  const [dragId, setDragId] = useState<OverviewCardId | null>(null);
  const [overId, setOverId] = useState<OverviewCardId | null>(null);
  const [resizing, setResizing] = useState<{ id: OverviewCardId; span: number; height: number | null } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<Partial<Record<OverviewCardId, HTMLDivElement | null>>>({});

  const defMap = new Map(cards.map((c) => [c.id, c]));

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    } catch {
      /* ignore quota errors */
    }
  }, [layout]);

  const isCustomized = (() => {
    const base = defaultLayout(cards);
    if (layout.order.some((id, idx) => base.order[idx] !== id)) return true;
    for (const c of cards) {
      if ((layout.spans[c.id] ?? c.defaultSpan) !== c.defaultSpan) return true;
      if (layout.heights[c.id]) return true;
    }
    return false;
  })();

  const handleDropOn = (targetId: OverviewCardId) => {
    if (!dragId || dragId === targetId) {
      setDragId(null);
      setOverId(null);
      return;
    }
    setLayout((prev) => {
      const nextOrder = prev.order.filter((id) => id !== dragId);
      const targetIdx = nextOrder.indexOf(targetId);
      if (targetIdx < 0) return prev;
      const oldIdx = prev.order.indexOf(dragId);
      const origTargetIdx = prev.order.indexOf(targetId);
      const insertAt = oldIdx < origTargetIdx ? targetIdx + 1 : targetIdx;
      nextOrder.splice(insertAt, 0, dragId);
      return { ...prev, order: nextOrder };
    });
    setDragId(null);
    setOverId(null);
  };

  const startResize = (id: OverviewCardId, e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const gridEl = gridRef.current;
    const tileEl = tileRefs.current[id];
    const def = defMap.get(id);
    if (!gridEl || !tileEl || !def) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const startRect = tileEl.getBoundingClientRect();
    const gridW = gridEl.getBoundingClientRect().width;
    const colUnit = (gridW + 20) / 12;
    const minSpan = def.minSpan ?? 4;
    const startSpan = layout.spans[id] ?? def.defaultSpan;
    const startH = layout.heights[id] ?? Math.round(startRect.height);
    let movedY = false;

    setResizing({ id, span: startSpan, height: layout.heights[id] ?? null });

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const nextSpan = snapSpan(Math.round((startRect.width + dx) / colUnit), minSpan);
      if (Math.abs(dy) > 14) movedY = true;
      const nextH = movedY ? Math.max(200, Math.min(1100, Math.round((startH + dy) / 20) * 20)) : (layout.heights[id] ?? null);
      setResizing({ id, span: nextSpan, height: nextH });
      setLayout((prev) => {
        const nextHeights = { ...prev.heights };
        if (nextH != null) nextHeights[id] = nextH;
        return { ...prev, spans: { ...prev.spans, [id]: nextSpan }, heights: nextHeights };
      });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setResizing(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const [armedId, setArmedId] = useState<OverviewCardId | null>(null);

  const resetCardHeight = (id: OverviewCardId) => {
    setLayout((prev) => {
      const nextH = { ...prev.heights };
      delete nextH[id];
      return { ...prev, heights: nextH };
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, minHeight: 24 }}>
        <span className="wb-desktop-only" style={{ fontSize: 11.5, color: "#9CA3AF" }}>
          悬停卡片顶部 <b style={{ color: "#6F767E" }}>⋮⋮</b> 可拖动排序 · 拖动右下角点阵可调整宽高（双击复原高度）
        </span>
        {isCustomized && (
          <button
            type="button"
            className="nbtn"
            onClick={() => setLayout(defaultLayout(cards))}
            style={{ fontSize: 11.5, padding: "3px 10px", display: "inline-flex", alignItems: "center", gap: 4, borderRadius: 999 }}
          >
            <RotateCcw size={12} /> 恢复默认布局
          </button>
        )}
      </div>

      <div ref={gridRef} className="wb-board-grid">
        {layout.order.map((id) => {
          const def = defMap.get(id);
          if (!def) return null;
          const span = layout.spans[id] ?? def.defaultSpan;
          const customH = layout.heights[id];
          const isDrag = dragId === id;
          const isOver = overId === id && dragId !== id;
          const isResizing = resizing?.id === id;

          return (
            <div
              key={id}
              ref={(el) => { tileRefs.current[id] = el; }}
              id={id === "action_hub" ? "overview-tables" : undefined}
              className={`wb-board-tile${isDrag ? " is-dragging" : ""}${isOver ? " is-over" : ""}${isResizing ? " is-resizing" : ""}`}
              style={{
                ["--tile-span" as string]: span,
                minHeight: customH ? `${customH}px` : undefined,
              }}
              draggable={armedId === id}
              onDragStart={(e) => {
                setDragId(id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
                setArmedId(null);
              }}
              onDragOver={(e) => {
                if (!dragId || dragId === id) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (overId !== id) setOverId(id);
              }}
              onDragLeave={() => {
                if (overId === id) setOverId(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOn(id);
                setArmedId(null);
              }}
            >
              <div
                className="wb-drag-handle wb-desktop-only"
                title={`拖动「${def.title}」调整位置`}
                onMouseEnter={() => setArmedId(id)}
                onMouseLeave={() => { if (!dragId) setArmedId(null); }}
                onMouseDown={() => setArmedId(id)}
              >
                <GripHorizontal size={14} />
              </div>

              <div className="wb-tile-body">{def.render()}</div>

              <div
                className="n-grip wb-desktop-only"
                title="拖动缩放卡片宽高（双击复原自动高度）"
                onPointerDown={(e) => startResize(id, e)}
                onDoubleClick={() => resetCardHeight(id)}
              >
                {Array.from({ length: 9 }).map((_, idx) => <i key={idx} />)}
              </div>

              {isResizing && (
                <div className="wb-resize-hud">
                  {spanLabel(resizing.span)}{resizing.height ? ` · 高 ${resizing.height}px` : ""}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <style>{`
        .wb-board-grid {
          display: grid;
          grid-template-columns: repeat(12, minmax(0, 1fr));
          gap: 20px;
          align-items: stretch;
        }
        .wb-board-tile {
          grid-column: span var(--tile-span, 6);
          position: relative;
          display: flex;
          flex-direction: column;
          min-width: 0;
          border-radius: 18px;
          transition: opacity 0.15s ease, outline-color 0.15s ease, transform 0.15s ease;
        }
        .wb-tile-body {
          flex: 1;
          display: flex;
          flex-direction: column;
          min-height: 0;
        }
        .wb-tile-body > .ncard,
        .wb-tile-body > section.ncard {
          flex: 1;
        }
        .wb-drag-handle {
          position: absolute;
          top: 5px;
          left: 50%;
          transform: translateX(-50%);
          z-index: 12;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 44px;
          height: 16px;
          border-radius: 999px;
          background: rgba(241, 242, 245, 0.92);
          color: #6F767E;
          cursor: grab;
          opacity: 0;
          transition: opacity 0.15s ease, background 0.15s ease, color 0.15s ease;
          border: 1px solid #E5E7EB;
        }
        .wb-board-tile:hover > .wb-drag-handle,
        .wb-board-tile.is-dragging > .wb-drag-handle {
          opacity: 1;
        }
        .wb-drag-handle:hover {
          background: #EEF2FF;
          color: #4B57E8;
          border-color: #C7D2FE;
        }
        .wb-drag-handle:active { cursor: grabbing; }
        .wb-board-tile > .n-grip {
          opacity: 0.35;
          transition: opacity 0.15s ease;
        }
        .wb-board-tile:hover > .n-grip,
        .wb-board-tile.is-resizing > .n-grip {
          opacity: 1;
        }
        .wb-board-tile.is-dragging {
          opacity: 0.42;
        }
        .wb-board-tile.is-over {
          outline: 2px dashed #4B57E8;
          outline-offset: 4px;
        }
        .wb-board-tile.is-resizing {
          outline: 2px solid #4B57E8;
          outline-offset: 2px;
          user-select: none;
        }
        .wb-resize-hud {
          position: absolute;
          right: 28px;
          bottom: 10px;
          z-index: 20;
          padding: 3px 9px;
          border-radius: 999px;
          background: #1F2128;
          color: #FFFFFF;
          font-size: 11px;
          font-weight: 600;
          pointer-events: none;
          box-shadow: 0 4px 12px rgba(15, 23, 42, 0.2);
        }
        @media (max-width: 1020px) {
          .wb-board-tile {
            grid-column: span 12 !important;
            min-height: auto !important;
          }
        }
      `}</style>
    </div>
  );
}
