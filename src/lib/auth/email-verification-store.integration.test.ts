import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getRedisClient } from "@/lib/redis";
import { consumeVerificationToken, issueVerificationToken } from "./email-verification-store";

const USER_ID = "0193a5e2-7c4b-7d8e-9f01-23456789abcd";
const ONE_DAY_SECONDS = 24 * 60 * 60;

describe("信箱驗證 token（連真的 Redis）", () => {
  beforeEach(async () => {
    // 只清空第 15 號測試資料庫（見 vitest.integration.config.mts）
    const client = await getRedisClient();
    await client.flushDb();
  });

  afterAll(async () => {
    const client = await getRedisClient();
    await client.close();
  });

  it("以雜湊存放，效期約 24 小時", async () => {
    const token = await issueVerificationToken(USER_ID);
    const client = await getRedisClient();
    const verificationKeys = await client.keys("email-verification:*");

    expect(verificationKeys).toHaveLength(1);
    expect(verificationKeys[0]).not.toContain(token);
    const ttl = await client.ttl(verificationKeys[0]);
    expect(ttl).toBeGreaterThan(ONE_DAY_SECONDS - 10);
    expect(ttl).toBeLessThanOrEqual(ONE_DAY_SECONDS);
  });

  it("第一次使用取得 userId，第二次就無效", async () => {
    const token = await issueVerificationToken(USER_ID);

    await expect(consumeVerificationToken(token)).resolves.toBe(USER_ID);
    await expect(consumeVerificationToken(token)).resolves.toBeNull();
  });

  it("同時使用同一顆 token，只有一個成功", async () => {
    const token = await issueVerificationToken(USER_ID);

    const results = await Promise.all([1, 2, 3, 4, 5].map(() => consumeVerificationToken(token)));

    expect(results.filter((userId) => userId === USER_ID)).toHaveLength(1);
  });

  it("亂填的 token 無效", async () => {
    await expect(consumeVerificationToken("not-a-real-token")).resolves.toBeNull();
  });
});
