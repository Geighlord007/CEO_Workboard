import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeJwt, SignJWT } from "jose";
import { signSessionToken, verifySessionToken } from "../google-auth";

vi.mock("../lib/env", () => ({
  env: { appSecret: "test-only-session-secret", googleClientId: "" },
}));

const dayMs = 24 * 60 * 60 * 1000;
const signedIn = Date.UTC(2026, 11, 4);
const account = { email: "test@example.invalid" };

afterEach(() => vi.useRealTimers());

describe("15-day sign-in session", () => {
  it("still works before the deadline and expires exactly 15 days after sign-in", async () => {
    vi.useFakeTimers({ now: signedIn });
    const token = await signSessionToken(account);
    const { exp, iat } = decodeJwt(token);
    expect(iat).toBe(signedIn / 1000);
    expect(exp).toBe((signedIn + 15 * dayMs) / 1000);

    vi.setSystemTime(signedIn + 15 * dayMs - 1000);
    await expect(verifySessionToken(token)).resolves.toMatchObject(account);

    vi.setSystemTime(signedIn + 15 * dayMs);
    await expect(verifySessionToken(token)).resolves.toBeNull();
  });

  it("applies the same cutoff to sessions issued with the old 30-day lifetime", async () => {
    vi.useFakeTimers({ now: signedIn });
    const token = await new SignJWT(account)
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("30d")
      .sign(new TextEncoder().encode("test-only-session-secret"));

    vi.setSystemTime(signedIn + 15 * dayMs - 1000);
    await expect(verifySessionToken(token)).resolves.toMatchObject(account);

    vi.setSystemTime(signedIn + 15 * dayMs);
    await expect(verifySessionToken(token)).resolves.toBeNull();
  });
});
