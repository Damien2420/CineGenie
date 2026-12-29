import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getRedisClient } from "@/lib/redis";
import { recordLoginAttempt } from "./attempt-limiter";

vi.mock("@/lib/redis", () => ({ getRedisClient: vi.fn() }));

// 計數規則在 attempt-limiter.integration.test.ts 用真的 Redis 測，這裡只測 Redis 故障
describe("Redis 故障時的嘗試次數限制", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("連線失敗時回傳 unavailable，並記錄錯誤", async () => {
    const connectionError = new Error("連不上 Redis");
    vi.mocked(getRedisClient).mockRejectedValue(connectionError);

    await expect(recordLoginAttempt("dev@example.com", "203.0.113.10")).resolves.toBe("unavailable");
    expect(console.error).toHaveBeenCalledWith("無法檢查嘗試次數", connectionError);
  });
});
