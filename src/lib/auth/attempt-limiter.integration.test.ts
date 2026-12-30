import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getRedisClient } from "@/lib/redis";
import { clearLoginAttempts, recordLoginAttempt, recordRegistrationAttempt } from "./attempt-limiter";

const EMAIL = "dev@example.com";
const CLIENT_IP = "203.0.113.10";

/**
 * 依序執行同一個動作多次
 * @param times 次數
 * @param action 要執行的動作，會收到從 0 開始的次序
 * @returns 每一次的結果
 */
async function repeat<Result>(times: number, action: (order: number) => Promise<Result>): Promise<Result[]> {
  const results: Result[] = [];
  for (let i = 0; i < times; i++) {
    results.push(await action(i));
  }
  return results;
}

describe("嘗試次數限制（連真的 Redis）", () => {
  beforeEach(async () => {
    // 只清空第 15 號測試資料庫（見 vitest.integration.config.mts）
    const client = await getRedisClient();
    await client.flushDb();
  });

  afterAll(async () => {
    const client = await getRedisClient();
    await client.close();
  });

  it("同一個 Email 前 5 次允許，第 6 次擋下，換 IP 也一樣", async () => {
    const results = await repeat(5, (order) => recordLoginAttempt(EMAIL, `203.0.113.${order}`));

    expect(results).toEqual(Array(5).fill("allowed"));
    await expect(recordLoginAttempt(EMAIL, "203.0.113.99")).resolves.toBe("limited");
  });

  it("同時送出 10 次，也只有 5 次允許", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => recordLoginAttempt(EMAIL, CLIENT_IP)));

    expect(results.filter((result) => result === "allowed")).toHaveLength(5);
  });

  it("同一個 IP 前 30 次允許，之後換 Email 也擋下，其他 IP 不受影響", async () => {
    const results = await repeat(30, (order) => recordLoginAttempt(`user${order}@example.com`, CLIENT_IP));

    expect(results).toEqual(Array(30).fill("allowed"));
    await expect(recordLoginAttempt("another@example.com", CLIENT_IP)).resolves.toBe("limited");
    await expect(recordLoginAttempt("another@example.com", "203.0.113.11")).resolves.toBe("allowed");
  });

  it("已被擋的 IP 不會再增加別人的 Email 次數", async () => {
    await repeat(30, (order) => recordLoginAttempt(`user${order}@example.com`, CLIENT_IP));
    await repeat(10, () => recordLoginAttempt(EMAIL, CLIENT_IP));

    await expect(recordLoginAttempt(EMAIL, "203.0.113.11")).resolves.toBe("allowed");
  });

  it("登入成功後 Email 次數歸零，IP 次數保留", async () => {
    await repeat(5, () => recordLoginAttempt(EMAIL, CLIENT_IP));
    await clearLoginAttempts(EMAIL);

    await expect(recordLoginAttempt(EMAIL, CLIENT_IP)).resolves.toBe("allowed");
    const client = await getRedisClient();
    await expect(client.get(`login-attempts:ip:${CLIENT_IP}`)).resolves.toBe("6");
  });

  it("計數 15 分鐘後消失，而且後續嘗試不會延長", async () => {
    await recordLoginAttempt(EMAIL, CLIENT_IP);
    const client = await getRedisClient();
    const emailKey = `login-attempts:email:${EMAIL}`;
    const initialTtl = await client.ttl(emailKey);
    expect(initialTtl).toBeGreaterThan(890);
    expect(initialTtl).toBeLessThanOrEqual(900);

    // 直接設定 expire 剩餘 100 秒，模擬時間過了大半，再嘗試一次
    await client.expire(emailKey, 100);
    await recordLoginAttempt(EMAIL, CLIENT_IP);

    expect(await client.ttl(emailKey)).toBeLessThanOrEqual(100);
  });

  it("註冊同一個 IP 前 10 次允許，第 11 次擋下，與登入分開計數", async () => {
    const results = await repeat(10, () => recordRegistrationAttempt(CLIENT_IP));

    expect(results).toEqual(Array(10).fill("allowed"));
    await expect(recordRegistrationAttempt(CLIENT_IP)).resolves.toBe("limited");
    await expect(recordLoginAttempt(EMAIL, CLIENT_IP)).resolves.toBe("allowed");
  });
});
