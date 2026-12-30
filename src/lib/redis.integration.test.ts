import { afterAll, expect, it } from "vitest";
import { getRedisClient } from "./redis";

afterAll(async () => {
  const client = await getRedisClient();
  await client.close();
});

it("Redis 收到指令卻沒有回應時，2 秒後放棄等待，恢復後可以繼續使用", async () => {
  const client = await getRedisClient();
  // 讓 Redis 暫停處理指令 2.5 秒，比指令的等待上限 2 秒長
  await client.sendCommand(["CLIENT", "PAUSE", "2500"]);

  await expect(client.get("any-key")).rejects.toThrow();
  await expect(client.ping()).resolves.toBe("PONG");
});
