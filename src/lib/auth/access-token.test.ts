import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS_TOKEN_TTL_SECONDS, signAccessToken, verifyAccessToken } from "./access-token";

/** 測試用密鑰：剛好 32 個字元 */
const TEST_SECRET = "test-secret-0123456789abcdefghij";

const USER_ID = "0193a5e2-7c4b-7d8e-9f01-23456789abcd";

/**
 * 把物件編成 JWT 的一段（base64url 格式的 JSON）
 * @param value 要編碼的 header 或 payload
 * @returns base64url 字串
 */
function encodeSegment(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

describe("access token", () => {
  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", TEST_SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("簽發的 token 可以驗證並取回使用者 id", async () => {
    const token = await signAccessToken(USER_ID);

    expect(token.split(".")).toHaveLength(3);
    await expect(verifyAccessToken(token)).resolves.toBe(USER_ID);
  });

  it("竄改 payload 後簽章對不上，回傳 null", async () => {
    const [header, , signature] = (await signAccessToken(USER_ID)).split(".");
    const forgedPayload = encodeSegment({ sub: "attacker-id" });

    await expect(verifyAccessToken(`${header}.${forgedPayload}.${signature}`)).resolves.toBeNull();
  });

  it("用別的密鑰簽的 token，回傳 null", async () => {
    vi.stubEnv("JWT_SECRET", "another-secret-0123456789abcdefg");
    const tokenFromOtherSecret = await signAccessToken(USER_ID);
    vi.stubEnv("JWT_SECRET", TEST_SECRET);

    await expect(verifyAccessToken(tokenFromOtherSecret)).resolves.toBeNull();
  });

  it("alg 為 none 的無簽章 token，回傳 null", async () => {
    const unsignedToken = `${encodeSegment({ alg: "none" })}.${encodeSegment({ sub: USER_ID })}.`;

    await expect(verifyAccessToken(unsignedToken)).resolves.toBeNull();
  });

  it("超過效期的 token，回傳 null", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T09:00:00Z"));
    const token = await signAccessToken(USER_ID);

    vi.setSystemTime(new Date(Date.now() + (ACCESS_TOKEN_TTL_SECONDS + 1) * 1000));

    await expect(verifyAccessToken(token)).resolves.toBeNull();
  });

  it("JWT_SECRET 太短時直接丟出錯誤，不當成未登入", async () => {
    vi.stubEnv("JWT_SECRET", "too-short");

    await expect(signAccessToken(USER_ID)).rejects.toThrow("JWT_SECRET");
    await expect(verifyAccessToken("any.token.value")).rejects.toThrow("JWT_SECRET");
  });
});
