import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getRedisClient } from "@/lib/redis";
import {
  REFRESH_TOKEN_TTL_SECONDS,
  issueRefreshToken,
  revokeAllRefreshTokens,
  revokeRefreshToken,
  rotateRefreshToken,
} from "./refresh-token-store";

const USER_ID = "0193a5e2-7c4b-7d8e-9f01-23456789abcd";
const OTHER_USER_ID = "0193a5e2-7c4b-7d8e-9f01-000000000000";

/**
 * 換發並斷言成功，回傳新 token；讓各測試不用重複寫型別判斷
 * @param refreshToken 要換發的 token
 * @returns 新的 refresh token
 */
async function rotateExpectingSuccess(refreshToken: string): Promise<string> {
  const result = await rotateRefreshToken(refreshToken);
  if (result.status !== "rotated") {
    throw new Error(`預期換發成功，實際為 ${result.status}`);
  }
  return result.refreshToken;
}

describe("refresh token 儲存（連真的 Redis）", () => {
  beforeEach(async () => {
    // 只清空第 15 號測試資料庫（見 vitest.integration.config.mts）
    const client = await getRedisClient();
    await client.flushDb();
  });

  afterAll(async () => {
    const client = await getRedisClient();
    await client.close();
  });

  it("簽發的 token 以雜湊存放，效期約 30 天", async () => {
    const token = await issueRefreshToken(USER_ID);
    const client = await getRedisClient();
    const refreshKeys = await client.keys("refresh:*");

    expect(refreshKeys).toHaveLength(1);
    expect(refreshKeys[0]).not.toContain(token);
    await expect(client.get(refreshKeys[0])).resolves.toBe(USER_ID);
    const ttl = await client.ttl(refreshKeys[0]);
    expect(ttl).toBeGreaterThan(REFRESH_TOKEN_TTL_SECONDS - 10);
  });

  it("換發後得到新 token，新 token 可以繼續換發", async () => {
    const firstToken = await issueRefreshToken(USER_ID);
    const secondToken = await rotateExpectingSuccess(firstToken);

    expect(secondToken).not.toBe(firstToken);
    await expect(rotateRefreshToken(secondToken)).resolves.toMatchObject({ status: "rotated", userId: USER_ID });
  });

  it("並發換發同一顆 token，全部拿到同一顆新 token", async () => {
    const token = await issueRefreshToken(USER_ID);

    const results = await Promise.all([1, 2, 3, 4, 5].map(() => rotateRefreshToken(token)));
    const newTokens = new Set(results.map((result) => (result.status === "rotated" ? result.refreshToken : result.status)));

    expect(newTokens.size).toBe(1);
    expect([...newTokens][0]).not.toBe("invalid");
  });

  it("超過寬限期後再用舊 token，判定重用並撤銷該使用者所有 token", async () => {
    const oldToken = await issueRefreshToken(USER_ID);
    const newToken = await rotateExpectingSuccess(oldToken);
    const otherDeviceToken = await issueRefreshToken(USER_ID);
    // 模擬寬限期已過：手動刪掉 rotated 紀錄，不用真的等 30 秒
    const client = await getRedisClient();
    const rotatedKeys = await client.keys("rotated:*");
    await client.del(rotatedKeys);

    await expect(rotateRefreshToken(oldToken)).resolves.toEqual({ status: "reused" });
    await expect(rotateRefreshToken(newToken)).resolves.toEqual({ status: "invalid" });
    await expect(rotateRefreshToken(otherDeviceToken)).resolves.toEqual({ status: "invalid" });
  });

  it("不存在的 token 判定為無效", async () => {
    await expect(rotateRefreshToken("not-a-real-token")).resolves.toEqual({ status: "invalid" });
  });

  it("登出撤銷的 token 再出現只算無效，不算重用", async () => {
    const token = await issueRefreshToken(USER_ID);
    await revokeRefreshToken(token);

    await expect(rotateRefreshToken(token)).resolves.toEqual({ status: "invalid" });
  });

  it("全部撤銷只影響該使用者", async () => {
    const userToken = await issueRefreshToken(USER_ID);
    const otherUserToken = await issueRefreshToken(OTHER_USER_ID);

    await revokeAllRefreshTokens(USER_ID);

    await expect(rotateRefreshToken(userToken)).resolves.toEqual({ status: "invalid" });
    await expect(rotateRefreshToken(otherUserToken)).resolves.toMatchObject({ status: "rotated" });
  });
});
