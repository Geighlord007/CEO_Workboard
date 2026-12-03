import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { trpc } from "@/providers/trpc";
import { useAuth } from "@/hooks/useAuth";
import { useLocale } from "@/hooks/useLocale";
import { DESTRUCTIVE_KINDS, type Step } from "@contracts/commands";
import { describeStepChanges, STAGE_CHANGE_KINDS } from "@contracts/stepDiff";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: { kind: string; id?: number; label: string; detail?: string }[];
  steps?: Step[];
  planId?: string;
}

interface AiDrawerProps {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  draftPrompt?: string;
  onDraftChange?: (v: string) => void;
}

const LEGACY_STORAGE_KEY = "wtc-ai-drawer-thread-v1";
const storageKeyFor = (userKey: string) => `wtc-ai-drawer-thread-v2:${userKey}`;
const QUICK_CHIPS_EN = [
  "Summarize BLG status (process, regulatory, contracts & reports)",
  "Compare hOPN assay quotes & cost model reports",
  "Search research reports on H&H Group or lactoferrin",
  "Summarize today's alerts, overdue tasks & open risks",
];
const QUICK_CHIPS_ZH = [
  "汇总 BLG 当前全貌（工艺、美安康法规、合同与研究报告）",
  "对比 hOPN 四家检测报价与成本模型报告",
  "搜一下研究报告里关于 H&H 健合或乳铁蛋白的核心结论",
  "汇总今日待处理预警、逾期任务与红灯风险",
];
let seq = 0;
const nextId = () => `t-${Date.now()}-${++seq}`;

function loadTurns(key: string): ChatTurn[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as ChatTurn[]) : [];
    const seen = new Set<string>();
    return parsed.map((turn, idx) => {
      const base = turn.id || `loaded-${idx}`;
      const id = seen.has(base) ? `${base}-${idx}-${++seq}` : base;
      seen.add(id);
      return id === turn.id ? turn : { ...turn, id };
    });
  } catch {
    return [];
  }
}

function renderInlineMd(line: string) {
  const parts = line.split(/(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s)）]+|\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, i) => {
    const mdLink = p.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (mdLink) {
      return (
        <a
          key={i}
          href={mdLink[2]}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "#4B57E8", fontWeight: 600, textDecoration: "underline", textUnderlineOffset: 2 }}
        >
          {mdLink[1]} ↗
        </a>
      );
    }
    if (/^https?:\/\//.test(p)) {
      return (
        <a
          key={i}
          href={p}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "#4B57E8", textDecoration: "underline", wordBreak: "break-all" }}
        >
          {p}
        </a>
      );
    }
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) {
      return <strong key={i} style={{ fontWeight: 600 }}>{p.slice(2, -2)}</strong>;
    }
    if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
      return <code key={i} style={{ background: "rgba(15,23,42,0.06)", padding: "0 4px", borderRadius: 4, fontSize: 12 }}>{p.slice(1, -1)}</code>;
    }
    return <span key={i}>{p}</span>;
  });
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function isTableSep(line: string): boolean {
  const s = line.trim();
  return /^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(s) && s.includes("-");
}

function renderAssistantMarkdown(text: string) {
  const lines = text.split(/\r?\n/);
  const nodes: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    if (!line.trim()) {
      nodes.push(<div key={`sp-${i}`} style={{ height: 4 }} />);
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const headers = parseTableRow(line);
      const bodyRows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim() && lines[j].includes("|")) {
        bodyRows.push(parseTableRow(lines[j]));
        j++;
      }
      nodes.push(
        <div key={`tbl-${i}`} style={{ overflowX: "auto", margin: "4px 0", borderRadius: 8, border: "1px solid #E5E7EB", background: "#FFFFFF" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: "#F8F9FB" }}>
                {headers.map((h, hi) => (
                  <th key={hi} style={{ textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #E5E7EB", fontWeight: 600, color: "#1F2128", whiteSpace: "nowrap" }}>
                    {renderInlineMd(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => (
                <tr key={ri} style={{ borderBottom: ri < bodyRows.length - 1 ? "1px solid #F1F2F4" : "none" }}>
                  {headers.map((_, ci) => {
                    const cell = row[ci] ?? "";
                    const keepOneLine = /^\d{4}-\d{2}-\d{2}$/.test(cell) || (!cell.includes("http") && cell.length <= 12);
                    return (
                      <td
                        key={ci}
                        style={{
                          padding: "5px 8px",
                          color: "#374151",
                          verticalAlign: "top",
                          whiteSpace: keepOneLine ? "nowrap" : undefined,
                        }}
                      >
                        {renderInlineMd(cell)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      i = j - 1;
      continue;
    }
    if (/^#{1,3}\s+/.test(line)) {
      nodes.push(<div key={`h-${i}`} style={{ fontWeight: 600, marginTop: 4 }}>{renderInlineMd(line.replace(/^#{1,3}\s+/, ""))}</div>);
      continue;
    }
    if (/^[-*•]\s+/.test(line)) {
      nodes.push(
        <div key={`li-${i}`} style={{ display: "flex", gap: 6, paddingLeft: 2 }}>
          <span>•</span>
          <span style={{ flex: 1 }}>{renderInlineMd(line.replace(/^[-*•]\s+/, ""))}</span>
        </div>,
      );
      continue;
    }
    nodes.push(<div key={`p-${i}`}>{renderInlineMd(line)}</div>);
  }
  return <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>{nodes}</div>;
}

function formatFriendlyError(err: unknown, isEn: boolean): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (/abort|cancel/i.test(msg)) return isEn ? "Stopped by user." : "已中止本次思考。";
  if (/timeout|timed out|408|504/i.test(msg)) return isEn ? "The assistant timed out. Try a shorter question." : "助手响应超时，请缩小问题范围或稍后重试。";
  if (/network|failed to fetch|load failed/i.test(msg)) return isEn ? "Network error. Please check your connection." : "网络连接中断，请检查网络后重试。";
  if (/unauthorized|401/i.test(msg)) return isEn ? "Session expired. Please sign in again." : "登录状态已过期，请刷新后重新登录。";
  return isEn ? "Assistant is temporarily unavailable. Please try again shortly." : "智能助手暂时不可用，请稍后再试。";
}

/** 右侧滑出式「✦ 问底账」抽屉（首页与底账 CRM 共用；CEO 只读可查、总助可批复写库） */
export function AiDrawer({ open, onClose, isAdmin, draftPrompt, onDraftChange }: AiDrawerProps) {
  const { isEn, t } = useLocale();
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const storageKey = storageKeyFor(user?.email || (user?.id ? `u-${user.id}` : "anon"));
  const [turns, setTurns] = useState<ChatTurn[]>(() => loadTurns(storageKey));
  const [localInput, setLocalInput] = useState("");
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [thinking, setThinking] = useState(false);
  const [chatErr, setChatErr] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const queryClient = useQueryClient();

  const input = draftPrompt !== undefined ? draftPrompt : localInput;
  const setInput = (val: string) => {
    if (onDraftChange) onDraftChange(val);
    else setLocalInput(val);
  };

  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setTurns(loadTurns(storageKey));
    setChecked({});
  }, [storageKey]);

  const exec = trpc.ai.execute.useMutation({
    onSuccess: (res) => {
      if (res.ok) {
        void queryClient.invalidateQueries();
        setChecked({});
        setTurns((prev) => [
          ...prev.map((x) => (x.steps?.length ? { ...x, steps: undefined, planId: undefined } : x)),
          { id: nextId(), role: "assistant", content: `✓ 已原子执行 ${res.executed} 项变更，看板与底账已同步刷新。` },
        ]);
      }
    },
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(turns.slice(-18)));
    } catch {
      /* ignore */
    }
  }, [turns, storageKey]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const stopThinking = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setThinking(false);
  };

  const sendText = async (raw: string) => {
    const v = raw.trim();
    if (!v || thinking || exec.isPending) return;
    const userTurn: ChatTurn = { id: nextId(), role: "user", content: v };
    const nextHistory = [...turns, userTurn].slice(-10).map((x) => ({ role: x.role, content: x.content }));
    setTurns((prev) => [...prev.slice(-18), userTurn]);
    setInput("");
    setChatErr(null);
    setThinking(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await utils.client.ai.chat.mutate({ messages: nextHistory }, { signal: ctrl.signal });
      const next: ChatTurn = {
        id: nextId(),
        role: "assistant",
        content: res.reply,
        citations: res.citations,
        steps: res.proposedSteps,
        planId: res.planId,
      };
      setTurns((prev) => [...prev.slice(-18), next]);
      if (res.proposedSteps.length > 0) {
        // 默认全部不勾选，删除与改阶段必须由总助手动逐条勾选
        const init: Record<number, boolean> = {};
        res.proposedSteps.forEach((_, idx) => {
          init[idx] = false;
        });
        setChecked(init);
      }
    } catch (err) {
      setChatErr(formatFriendlyError(err, isEn));
    } finally {
      abortRef.current = null;
      setThinking(false);
    }
  };

  const latestTurnWithSteps = [...turns].reverse().find((x) => x.steps && x.steps.length > 0) ?? null;
  const latestProposed = latestTurnWithSteps?.steps ?? null;
  const latestPlanId = latestTurnWithSteps?.planId;
  const selectedIndices = latestProposed
    ? latestProposed.map((_, idx) => idx).filter((idx) => checked[idx] === true)
    : [];

  const executeSelected = () => {
    if (!isAdmin || !latestPlanId || selectedIndices.length === 0 || exec.isPending) return;
    exec.mutate({ planId: latestPlanId, selectedIndices });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="问底账 AI 助理"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: "fixed", inset: 0, zIndex: 70, background: "rgba(15, 23, 42, 0.16)",
        backdropFilter: "blur(2px)", display: "flex", justifyContent: "flex-end",
      }}
    >
      <aside
        style={{
          width: "min(580px, 100%)", height: "100%", background: "#FFFFFF",
          boxShadow: "-8px 0 36px rgba(15, 23, 42, 0.10)", display: "flex", flexDirection: "column",
        }}
      >
        <div style={{ height: 64, padding: "0 20px", display: "flex", alignItems: "center", gap: 10, borderBottom: "1px solid #F1F2F4", flex: "none" }}>
          <span style={{ width: 28, height: 28, borderRadius: 999, background: "#F5F6F8", color: "#4B57E8", display: "grid", placeItems: "center", fontWeight: 700 }}>✦</span>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1F2128" }}>{t("Ask DB", "问底账")}</span>
          <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "#E7F7EF", color: "#138A53", fontWeight: 500 }}>{t("DB Connected", "全库已连通")}</span>
          {turns.length > 0 && (
            <button className="nicon" style={{ marginLeft: "auto" }} onClick={() => setTurns([])}>{t("Clear", "清空")}</button>
          )}
          <button
            onClick={onClose}
            style={{
              marginLeft: turns.length > 0 ? 4 : "auto", width: 30, height: 30, borderRadius: 999,
              border: "none", background: "#F5F6F8", color: "#6F767E", cursor: "pointer", fontSize: 16,
            }}
          >
            ×
          </button>
        </div>

        <div style={{ padding: "10px 20px", display: "flex", gap: 6, flexWrap: "wrap", borderBottom: "1px solid #F1F2F4", flex: "none" }}>
          {(isEn ? QUICK_CHIPS_EN : QUICK_CHIPS_ZH).map((c) => (
            <button
              key={c}
              onClick={() => void sendText(c)}
              disabled={thinking}
              style={{
                fontSize: 11, padding: "4px 10px", borderRadius: 999, border: "none",
                background: "#F5F6F8", color: "#1F2128", cursor: "pointer",
              }}
            >
              {c}
            </button>
          ))}
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "14px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
          {turns.length === 0 && (
            <div style={{ fontSize: 12, color: "#6F767E", lineHeight: 1.7, padding: "12px 2px" }}>
              {t(
                "Ask anything across accounts, deals, investors, suppliers, or industry records—or paste meeting notes to draft action steps.",
                "可直接提问客户、商机、投资人、供应商或行业公司库进展，也可粘贴一段聊天纪要由我拆解为待批复步骤。",
              )}
            </div>
          )}
          {turns.map((t) => (
            <div key={t.id} style={{ display: "flex", justifyContent: t.role === "user" ? "flex-end" : "flex-start" }}>
              <div
                style={{
                  maxWidth: "88%",
                  padding: "10px 14px",
                  borderRadius: t.role === "user" ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                  background: t.role === "user" ? "#1F2128" : "#F5F6F8",
                  color: t.role === "user" ? "#FFFFFF" : "#1F2128",
                  fontSize: 13,
                  lineHeight: 1.6,
                  whiteSpace: "pre-wrap",
                }}
              >
                {t.role === "assistant" ? renderAssistantMarkdown(t.content) : <div>{t.content}</div>}
                {t.citations && t.citations.length > 0 && (
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 8 }}>
                    {t.citations.map((c, idx) => (
                      <span
                        key={idx}
                        title={c.detail}
                        style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "#FFFFFF", color: "#6F767E" }}
                      >
                        {c.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {thinking && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, color: "#4B57E8", background: "#F5F6FF", padding: "8px 12px", borderRadius: 10 }}>
              <span>{t("Searching workspace & thinking…", "正在检索全库并思考…")}</span>
              <button className="nicon" onClick={stopThinking} style={{ color: "#D64545", fontWeight: 600 }}>
                {t("Stop", "中止")}
              </button>
            </div>
          )}
          {chatErr && <div style={{ fontSize: 12, color: "#D64545" }}>{chatErr}</div>}

          {latestProposed && latestProposed.length > 0 && (
            <div style={{ borderRadius: 16, background: "#F5F6F8", padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
                <span style={{ fontWeight: 600, color: "#1F2128" }}>{t("Proposed Actions", "待批复操作")} ({selectedIndices.length}/{latestProposed.length})</span>
                <button className="nicon" onClick={() => setTurns((prev) => prev.map((x) => (x.steps?.length ? { ...x, steps: undefined, planId: undefined } : x)))}>{t("Collapse", "收起")}</button>
              </div>
              <div style={{ fontSize: 11, color: "#6F767E" }}>
                {t("Review field changes and manually check items to approve.", "请核对字段前后值，手动勾选确认后再批准执行（删除与改阶段须逐条确认）。")}
              </div>
              {latestProposed.map((s, idx) => {
                const diffs = describeStepChanges(s);
                const isDestructive = DESTRUCTIVE_KINDS.has(s.kind);
                const isStage = STAGE_CHANGE_KINDS.has(s.kind);
                return (
                  <label key={idx} style={{ display: "flex", flexDirection: "column", gap: 6, background: "#FFFFFF", padding: "9px 10px", borderRadius: 10, fontSize: 12, cursor: "pointer", border: isDestructive ? "1px solid #F3C4C4" : isStage ? "1px solid #F2DEC0" : "1px solid #ECEEF2" }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={checked[idx] === true}
                        onChange={(e) => setChecked((prev) => ({ ...prev, [idx]: e.target.checked }))}
                      />
                      <span style={{ flex: 1, fontWeight: 500, color: isDestructive ? "#D64545" : "#1F2128" }}>{s.label}</span>
                      {isDestructive && <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 999, background: "#FCEAEA", color: "#D64545", fontWeight: 600 }}>{t("Delete", "删除")}</span>}
                      {isStage && <span style={{ fontSize: 10, padding: "1px 6px", borderRadius: 999, background: "#FEF4E4", color: "#B56A00", fontWeight: 600 }}>{t("Stage", "改阶段")}</span>}
                    </div>
                    {diffs.length > 0 && (
                      <div style={{ paddingLeft: 22, display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#555B66" }}>
                        {diffs.map((d, di) => (
                          <div key={di} style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <span style={{ color: "#8B919A" }}>{d.field}:</span>
                            {d.before !== null && (
                              <>
                                <span style={{ textDecoration: "line-through", color: "#9AA0A8" }}>{d.before}</span>
                                <span>→</span>
                              </>
                            )}
                            <span style={{ color: "#1F2128", fontWeight: 500 }}>{d.after ?? "（空）"}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </label>
                );
              })}
              {isAdmin ? (
                <button
                  className="nbtn nbtn-accent"
                  disabled={!latestPlanId || selectedIndices.length === 0 || exec.isPending}
                  onClick={executeSelected}
                >
                  {exec.isPending ? t("Applying…", "执行中…") : t(`Apply (${selectedIndices.length})`, `批准执行 (${selectedIndices.length})`)}
                </button>
              ) : (
                <div style={{ fontSize: 11, color: "#6F767E" }}>{t("Batch AI writes require Admin approval. You can still edit items directly in tables.", "批量 AI 写库需管理员确认；日常新增/跟进可直接在看板操作。")}</div>
              )}
              {exec.data && !exec.data.ok && (
                <div style={{ fontSize: 11, color: "#D64545" }}>{exec.data.message}</div>
              )}
            </div>
          )}
        </div>

        <div style={{ padding: "12px 20px 16px", borderTop: "1px solid #F1F2F4", flex: "none" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", background: "#F5F6F8", borderRadius: 14, padding: "8px 8px 8px 12px" }}>
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void sendText(input);
                }
              }}
              placeholder={t("Ask about any record, or paste meeting notes…", "问任何底账问题，或粘贴会议纪要…")}
              style={{ flex: 1, border: "none", background: "transparent", outline: "none", fontSize: 12, resize: "none", lineHeight: 1.5 }}
              disabled={thinking}
            />
            {thinking ? (
              <button className="nbtn" style={{ color: "#D64545", borderColor: "#F3C4C4" }} onClick={stopThinking}>
                {t("Stop", "中止")}
              </button>
            ) : (
              <button
                className="nbtn nbtn-accent"
                onClick={() => void sendText(input)}
                disabled={!input.trim()}
              >
                {t("Send", "发送")}
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
