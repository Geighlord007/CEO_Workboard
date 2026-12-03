import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifySlackSignature } from "../slackBot";

describe("Slack Bot security verification", () => {
  const secret = "test-signing-secret-123";
  const body = JSON.stringify({ type: "url_verification", challenge: "abc123" });

  it("accepts a valid HMAC-SHA256 signature within 5 minutes", () => {
    const now = 1_765_000_000;
    const ts = String(now - 30);
    const sig = `v0=${crypto.createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex")}`;
    expect(verifySlackSignature(secret, ts, sig, body, now)).toBe(true);
  });

  it("rejects tampered bodies or wrong secrets", () => {
    const now = 1_765_000_000;
    const ts = String(now);
    const sig = `v0=${crypto.createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex")}`;
    expect(verifySlackSignature(secret, ts, sig, body + " ", now)).toBe(false);
    expect(verifySlackSignature("wrong-secret", ts, sig, body, now)).toBe(false);
  });

  it("rejects stale timestamps older than 5 minutes (replay attack)", () => {
    const now = 1_765_000_000;
    const ts = String(now - 400);
    const sig = `v0=${crypto.createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex")}`;
    expect(verifySlackSignature(secret, ts, sig, body, now)).toBe(false);
  });
});
