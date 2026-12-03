/**
 * WorkBoard Assistant · Slack 1v1 机器人私信双向对话 + 云端定时简报推送
 * 安全边界：
 *  1) 严格校验 Slack HMAC-SHA256 请求签名（X-Slack-Signature + 5分钟防重放）；
 *  2) 严格单用户白名单（仅允许 SLACK_ALLOWED_USER_ID 的 1v1 私信 channel_type==="im"）；
 *  3) 写库强制两段式确认：先发变更预览提案，仅当本人明确回复「确认/确认执行」才原子写入。
 */
import crypto from "node:crypto";
import type { Hono } from "hono";
import type { HttpBindings } from "@hono/node-server";
import { env } from "./lib/env";
import { runPersonalAgent, type AgentChatInputMessage } from "./agent";
import { saveProposal, runApprovedProposal } from "./proposalStore";
import { executeSteps } from "./execute";
import { describeStepChanges } from "@contracts/stepDiff";
import { getDailyBriefing } from "./briefing";
import { formatAmount } from "@contracts/crm";

export function verifySlackSignature(
  signingSecret: string,
  timestamp: string | undefined,
  signature: string | undefined,
  rawBody: string,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  if (!signingSecret || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > 300) return false;
  const base = `v0:${timestamp}:${rawBody}`;
  const expected = `v0=${crypto.createHmac("sha256", signingSecret).update(base).digest("hex")}`;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function toSlackMrkdwn(input: string): string {
  const lines = String(input || "").replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  const cleanInline = (s: string) =>
    s
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "<$2|$1>")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*\n]+)\*/g, "$1");

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) { out.push(""); continue; }
    if (trimmed.includes("|") && i + 1 < lines.length && /^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(lines[i + 1].trim())) {
      const splitRow = (r: string) => r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => cleanInline(c.trim()));
      const headers = splitRow(trimmed);
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        const cells = splitRow(lines[i]);
        const parts = cells.map((c, idx) => (idx === 0 ? c : (headers[idx] ? `${headers[idx]}：${c}` : c))).filter(Boolean);
        if (parts.length) out.push(`• ${parts.join("｜")}`);
        i++;
      }
      i--;
      out.push("");
      continue;
    }
    const hMatch = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (hMatch) {
      if (out.length && out[out.length - 1] !== "") out.push("");
      out.push(`▸ ${cleanInline(hMatch[1].trim())}`);
      continue;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      out.push(`• ${cleanInline(trimmed.replace(/^[-*]\s+/, ""))}`);
      continue;
    }
    out.push(cleanInline(raw));
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function slackPost(method: string, body: Record<string, unknown>) {
  const payload = method === "chat.postMessage"
    ? { unfurl_links: false, unfurl_media: false, ...body }
    : body;
  const res = await fetch(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.slack.botToken}`,
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { ok?: boolean; error?: string; channel?: { id?: string } };
  if (!res.ok || !data.ok) throw new Error(`Slack ${method} failed: ${data.error ?? res.status}`);
  return data;
}

const CONFIRM_RE = /^(确认|确定|确认执行|同意|好|ok|yes|y)$/i;
const CANCEL_RE = /^(取消|放弃|不用了|cancel|no|n)$/i;

interface DmSession {
  history: AgentChatInputMessage[];
  pendingPlanId: string | null;
  pendingCount: number;
  updatedAt: number;
}
const sessions = new Map<string, DmSession>();
const seenEvents = new Map<string, number>();

function getSession(userId: string): DmSession {
  const now = Date.now();
  const prev = sessions.get(userId);
  if (prev && now - prev.updatedAt < 30 * 60_000) return prev;
  const fresh: DmSession = { history: [], pendingPlanId: null, pendingCount: 0, updatedAt: now };
  sessions.set(userId, fresh);
  return fresh;
}

async function handleUserDm(channel: string, userId: string, rawText: string) {
  const text = rawText.trim();
  if (!text) return;
  const sess = getSession(userId);
  sess.updatedAt = Date.now();

  if (sess.pendingPlanId && CONFIRM_RE.test(text)) {
    const planId = sess.pendingPlanId;
    sess.pendingPlanId = null;
    const res = await runApprovedProposal({ planId, approvedBy: `slack:${userId}`, executor: executeSteps });
    const msg = res.ok
      ? `✅ 已安全写入 ${res.executed} 项变更到 WorkBoard 底账。`
      : `❌ 执行未完成：${res.message}`;
    await slackPost("chat.postMessage", { channel, text: msg });
    return;
  }
  if (sess.pendingPlanId && CANCEL_RE.test(text)) {
    sess.pendingPlanId = null;
    await slackPost("chat.postMessage", { channel, text: "已取消上述待写入提案，底账未作任何修改。" });
    return;
  }

  sess.history = [...sess.history.slice(-8), { role: "user", content: text }];
  try {
    const res = await runPersonalAgent(sess.history);
    let out = toSlackMrkdwn(res.reply);
    if (res.proposedSteps.length > 0) {
      const saved = await saveProposal(res.proposedSteps, `slack:${userId}`);
      sess.pendingPlanId = saved.planId;
      sess.pendingCount = res.proposedSteps.length;
      const lines = res.proposedSteps.map((s, i) => {
        const diffs = describeStepChanges(s)
          .map((d) => (d.before ? `${d.field}: ${d.before} → ${d.after}` : `${d.field}: ${d.after}`))
          .join("；");
        return `${i + 1}. ${s.label}${diffs ? `（${diffs}）` : ""}`;
      });
      out += `\n\n*待确认变更（${lines.length} 项，15 分钟内有效）：*\n${lines.join("\n")}\n\n👉 如确认写入请回复 *确认*，放弃请回复 *取消*。`;
    }
    sess.history = [...sess.history.slice(-8), { role: "assistant", content: res.reply }];
    await slackPost("chat.postMessage", { channel, text: out.slice(0, 3800) });
  } catch (err) {
    console.error("[slackBot] handleUserDm error:", err);
    await slackPost("chat.postMessage", { channel, text: "抱歉，查询 WorkBoard 时遇到临时异常，请稍后再试。" });
  }
}

export function formatCloudBriefingText(
  b: Awaited<ReturnType<typeof getDailyBriefing>>,
  publicUrl = env.publicUrl,
): string {
  const lines: string[] = [`*WorkBoard 云端每日节点巡检（${b.today}）*`];
  if (b.pendingPayments.length > 0) {
    lines.push(`• *待处理付款/开票（${b.pendingPayments.length}）*：` + b.pendingPayments.slice(0, 4).map((p) => `${p.subjectName}·${p.title} ${formatAmount(p.amount, p.currency)}（${p.dueDate ?? p.paidStatus}）`).join("；"));
  }
  if (b.overdueMaterials.length > 0) {
    lines.push(`• *合规/GRAS 卡点材料（${b.overdueMaterials.length}）*：` + b.overdueMaterials.slice(0, 4).map((m) => `${m.complianceTitle}·${m.title}${m.dueDate ? `(${m.dueDate})` : ""}`).join("；"));
  }
  if (b.waitingOnMe.length > 0) {
    lines.push(`• *卡在我方待拍板（${b.waitingOnMe.length}）*：` + b.waitingOnMe.slice(0, 4).map((w) => w.title).join("、"));
  }
  if (b.overdueTasks.length > 0) {
    lines.push(`• *逾期任务（${b.overdueTasks.length}）*：` + b.overdueTasks.slice(0, 4).map((t) => `${t.title}(${t.dueDate})`).join("、"));
  }
  if (lines.length === 1) lines.push("✅ 今日无到期付款、合规卡点或逾期任务。");
  if (publicUrl) lines.push(`\n🔗 *WorkBoard 看板*：${publicUrl}`);
  return lines.join("\n");
}

export function registerSlackBot(app: Hono<{ Bindings: HttpBindings }>) {
  app.post("/api/slack/events", async (c) => {
    const rawBody = await c.req.text();
    if (!env.slack.signingSecret || !env.slack.botToken || !env.slack.allowedUserId) {
      return c.json({ error: "Slack bot not configured" }, 503);
    }
    const ts = c.req.header("x-slack-request-timestamp");
    const sig = c.req.header("x-slack-signature");
    if (!verifySlackSignature(env.slack.signingSecret, ts, sig, rawBody)) {
      return c.json({ error: "Invalid Slack signature" }, 401);
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return c.json({ error: "Invalid JSON" }, 400);
    }

    if (payload.type === "url_verification" && typeof payload.challenge === "string") {
      return c.json({ challenge: payload.challenge });
    }

    if (c.req.header("x-slack-retry-num")) {
      return c.json({ ok: true });
    }

    const eventId = typeof payload.event_id === "string" ? payload.event_id : "";
    const now = Date.now();
    for (const [k, t] of seenEvents) if (now - t > 10 * 60_000) seenEvents.delete(k);
    if (eventId && seenEvents.has(eventId)) return c.json({ ok: true });
    if (eventId) seenEvents.set(eventId, now);

    const ev = (payload.event ?? {}) as Record<string, unknown>;
    const isAllowedDm =
      ev.type === "message" &&
      ev.channel_type === "im" &&
      !ev.bot_id &&
      !ev.subtype &&
      ev.user === env.slack.allowedUserId &&
      typeof ev.channel === "string" &&
      typeof ev.text === "string";

    if (isAllowedDm) {
      void handleUserDm(ev.channel as string, ev.user as string, ev.text as string);
    }
    return c.json({ ok: true });
  });

  /** 云端定时兜底推送（供 Cloud Scheduler 调用，电脑关机也能推付款/合规到期） */
  app.post("/api/cron/slack-briefing", async (c) => {
    const auth = c.req.header("authorization") ?? "";
    if (!env.slack.cronSecret || auth !== `Bearer ${env.slack.cronSecret}`) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    if (!env.slack.botToken || !env.slack.allowedUserId) {
      return c.json({ error: "Slack bot not configured" }, 503);
    }
    const briefing = await getDailyBriefing();
    const open = await slackPost("conversations.open", { users: env.slack.allowedUserId });
    const channel = open.channel?.id;
    if (!channel) return c.json({ error: "Failed to open DM" }, 500);
    const text = formatCloudBriefingText(briefing);
    await slackPost("chat.postMessage", { channel, text });
    return c.json({ ok: true, today: briefing.today });
  });
}
