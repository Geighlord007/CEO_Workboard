import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { trpc } from "@/providers/trpc";
import { useLocale } from "@/hooks/useLocale";
import { DESTRUCTIVE_KINDS, type Step } from "@contracts/commands";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: { kind: string; id?: number; label: string; detail?: string }[];
  steps?: Step[];
}

interface AiDrawerProps {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  draftPrompt?: string;
  onDraftChange?: (v: string) => void;
}

const STORAGE_KEY = "wtc-ai-drawer-thread-v1";
const QUICK_CHIPS_EN = [
  "Which deals have stalled >14 days?",
  "Show investors in Pitched / TS / DD",
  "Summarize overdue tasks and open risks",
];
const QUICK_CHIPS_ZH = [
  "哪些商机超 14 天停滞？",
  "查一下进入路演和 TS 的投资人",
  "汇总本周逾期任务和红灯风险",
];
let seq = 0;
const nextId = () => `t-${++seq}`;

function loadTurns(): ChatTurn[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ChatTurn[]) : [];
  } catch {
    return [];
  }
}

/** 右侧滑出式「✦ 问底账」抽屉（首页与底账 CRM 共用；CEO 只读可查、总助可批复写库） */
export function AiDrawer({ open, onClose, isAdmin, draftPrompt, onDraftChange }: AiDrawerProps) {
  const { isEn, t } = useLocale();
  const [turns, setTurns] = useState<ChatTurn[]>(loadTurns);
  const [localInput, setLocalInput] = useState("");
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const queryClient = useQueryClient();

  const input = draftPrompt !== undefined ? draftPrompt : localInput;
  const setInput = (val: string) => {
    if (onDraftChange) onDraftChange(val);
    else setLocalInput(val);
  };

  const chat = trpc.ai.chat.useMutation({
    onSuccess: (res) => {
      const next: ChatTurn = {
        id: nextId(),
        role: "assistant",
        content: res.reply,
        citations: res.citations,
        steps: res.proposedSteps,
      };
      setTurns((prev) => [...prev.slice(-18), next]);
      if (res.proposedSteps.length > 0) {
        const init: Record<number, boolean> = {};
        res.proposedSteps.forEach((_, idx) => {
          init[idx] = true;
        });
        setChecked(init);
      }
    },
  });

  const exec = trpc.ai.execute.useMutation({
    onSuccess: (res) => {
      if (res.ok) {
        void queryClient.invalidateQueries();
        setTurns((prev) => [
          ...prev.map((t) => (t.steps?.length ? { ...t, steps: undefined } : t)),
          { id: nextId(), role: "assistant", content: `✓ 已原子执行 ${res.executed} 项变更，看板与底账已同步刷新。` },
        ]);
      }
    },
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(turns.slice(-18)));
    } catch {
      /* ignore */
    }
  }, [turns]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sendText = (raw: string) => {
    const v = raw.trim();
    if (!v || chat.isPending || exec.isPending) return;
    const userTurn: ChatTurn = { id: nextId(), role: "user", content: v };
    const nextHistory = [...turns, userTurn].slice(-10).map((t) => ({ role: t.role, content: t.content }));
    setTurns((prev) => [...prev.slice(-18), userTurn]);
    setInput("");
    chat.mutate({ messages: nextHistory });
  };

  const latestProposed = [...turns].reverse().find((t) => t.steps && t.steps.length > 0)?.steps ?? null;
  const selectedSteps = latestProposed ? latestProposed.filter((_, idx) => checked[idx] !== false) : [];

  const executeSelected = () => {
    if (!isAdmin || selectedSteps.length === 0 || exec.isPending) return;
    exec.mutate({ steps: selectedSteps });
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
          width: "min(440px, 100%)", height: "100%", background: "#FFFFFF",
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
              onClick={() => sendText(c)}
              disabled={chat.isPending}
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
                <div>{t.content}</div>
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
          {chat.isPending && <div style={{ fontSize: 12, color: "#4B57E8" }}>{t("Searching workspace & thinking…", "正在检索全库并思考…")}</div>}
          {chat.error && <div style={{ fontSize: 12, color: "#D64545" }}>{t("Request failed: ", "请求失败：")}{chat.error.message}</div>}

          {latestProposed && latestProposed.length > 0 && (
            <div style={{ borderRadius: 16, background: "#F5F6F8", padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
                <span style={{ fontWeight: 600, color: "#1F2128" }}>{t("Proposed Actions", "待批复操作")} ({selectedSteps.length}/{latestProposed.length})</span>
                <button className="nicon" onClick={() => setTurns((prev) => prev.map((t) => (t.steps?.length ? { ...t, steps: undefined } : t)))}>{t("Collapse", "收起")}</button>
              </div>
              {latestProposed.map((s, idx) => (
                <label key={idx} style={{ display: "flex", alignItems: "flex-start", gap: 8, background: "#FFFFFF", padding: "8px 10px", borderRadius: 10, fontSize: 12, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={checked[idx] !== false}
                    onChange={(e) => setChecked((prev) => ({ ...prev, [idx]: e.target.checked }))}
                  />
                  <span style={{ flex: 1, color: DESTRUCTIVE_KINDS.has(s.kind) ? "#D64545" : "#1F2128" }}>{s.label}</span>
                  {DESTRUCTIVE_KINDS.has(s.kind) && <span style={{ fontSize: 11, color: "#D64545" }}>{t("Destructive", "破坏性")}</span>}
                </label>
              ))}
              {isAdmin ? (
                <button
                  className="nbtn nbtn-accent"
                  disabled={selectedSteps.length === 0 || exec.isPending}
                  onClick={executeSelected}
                >
                  {exec.isPending ? t("Applying…", "执行中…") : t(`Apply (${selectedSteps.length})`, `批准执行 (${selectedSteps.length})`)}
                </button>
              ) : (
                <div style={{ fontSize: 11, color: "#6F767E" }}>{t("Batch AI writes require Admin approval. You can still edit items directly in tables.", "批量 AI 写库需管理员确认；日常新增/跟进可直接在看板操作。")}</div>
              )}
              {exec.data && !exec.data.ok && (
                <div style={{ fontSize: 11, color: "#D64545" }}>{t(`Step ${exec.data.at + 1} failed: `, `第 ${exec.data.at + 1} 步失败：`)}{exec.data.message}</div>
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
                  sendText(input);
                }
              }}
              placeholder={t("Ask about any record, or paste meeting notes…", "问任何底账问题，或粘贴会议纪要…")}
              style={{ flex: 1, border: "none", background: "transparent", outline: "none", fontSize: 12, resize: "none", lineHeight: 1.5 }}
              disabled={chat.isPending}
            />
            <button
              className="nbtn nbtn-accent"
              onClick={() => sendText(input)}
              disabled={chat.isPending || !input.trim()}
            >
              {t("Send", "发送")}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
