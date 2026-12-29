import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 用假的 createClient 取代真正的 redis 套件，測試不需要真的 Redis
const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
vi.mock("redis", () => ({ createClient: createClientMock }));

import { getRedisClient } from "./redis";

/**
 * 建立假的 Redis client
 * @param connectResult connect() 要成功還是失敗
 * @returns 有 on 與 connect 方法的假 client
 */
function createFakeClient(connectResult: "success" | "failure") {
  return {
    on: vi.fn(),
    connect: vi.fn(() =>
      connectResult === "success" ? Promise.resolve() : Promise.reject(new Error("ECONNREFUSED")),
    ),
  };
}

describe("getRedisClient", () => {
  beforeEach(() => {
    vi.stubEnv("REDIS_URL", "redis://localhost:6379");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    createClientMock.mockReset();
    // 清掉模組存在 globalThis 的快取，讓每個測試都從「還沒連線」開始
    delete (globalThis as { redisClientPromise?: unknown }).redisClientPromise;
  });

  it("多次呼叫只建立一條連線", async () => {
    const fakeClient = createFakeClient("success");
    createClientMock.mockReturnValue(fakeClient);

    const [firstClient, secondClient] = await Promise.all([getRedisClient(), getRedisClient()]);

    expect(firstClient).toBe(fakeClient);
    expect(secondClient).toBe(fakeClient);
    expect(createClientMock).toHaveBeenCalledTimes(1);
  });

  it("連線失敗後，下一次呼叫會重新建立連線", async () => {
    const failingClient = createFakeClient("failure");
    const workingClient = createFakeClient("success");
    createClientMock.mockReturnValueOnce(failingClient).mockReturnValueOnce(workingClient);

    await expect(getRedisClient()).rejects.toThrow("ECONNREFUSED");
    await expect(getRedisClient()).resolves.toBe(workingClient);
    expect(createClientMock).toHaveBeenCalledTimes(2);
  });

  it("一直連不上時，2 秒後放棄等待；之後連上了，繼續用同一條連線", async () => {
    vi.useFakeTimers();
    let finishConnecting = () => {};
    const slowClient = {
      on: vi.fn(),
      connect: vi.fn(() => new Promise<void>((resolve) => (finishConnecting = resolve))),
    };
    createClientMock.mockReturnValue(slowClient);

    // 先掛上斷言再推進時間，否則 Promise 失敗時沒有人接住，會變成未處理的錯誤
    const assertion = expect(getRedisClient()).rejects.toThrow("等待 Redis 連線逾時");
    await vi.advanceTimersByTimeAsync(2000);
    await assertion;

    finishConnecting();
    await expect(getRedisClient()).resolves.toBe(slowClient);
    expect(createClientMock).toHaveBeenCalledTimes(1);
  });

  it("沒有設定 REDIS_URL 時拋出錯誤", async () => {
    vi.stubEnv("REDIS_URL", "");

    await expect(getRedisClient()).rejects.toThrow("缺少環境變數 REDIS_URL");
    expect(createClientMock).not.toHaveBeenCalled();
  });
});
