import { createClient, type RedisClientType } from "redis";

// 與 prisma.ts 相同：開發模式熱重載會重新執行模組，把連線存在 globalThis 才能重複使用。
// 這裡存的是 Promise 而不是 client：connect() 是非同步的，同時有多個請求進來時，
// 大家等同一個 Promise，才不會各自建立一條連線
const globalForRedis = globalThis as unknown as {
  redisClientPromise: Promise<RedisClientType> | undefined;
};

/** 等待連線與每個指令的時間上限（毫秒）；Redis 故障時 client 會一直等待，不設上限的話頁面會卡住 */
const REDIS_TIMEOUT_MILLISECONDS = 2000;

/**
 * 建立 Redis 連線並等待連上
 * @returns 已連線的 Redis client
 * @throws 未設定 REDIS_URL 或網址格式不正確時拋出錯誤；Redis 連不上時不會拋出，client 會一直重試，這個 Promise 會一直等待
 */
async function createRedisClient(): Promise<RedisClientType> {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    throw new Error("缺少環境變數 REDIS_URL，請參考 .env.example 建立 .env");
  }

  const client: RedisClientType = createClient({
    url: redisUrl,
    // rejectInFlight：指令已經送出、還在等回覆時，也適用時間上限；預設只限制還沒送出的指令
    commandOptions: { timeout: REDIS_TIMEOUT_MILLISECONDS, rejectInFlight: true },
  });
  // 一定要監聽 error：沒有監聽時，連線中斷會變成未處理的錯誤，讓整個 Node 行程結束；
  // 有監聽時只會記錄下來，client 會自動重新連線
  client.on("error", (error) => {
    console.error("Redis 連線錯誤", error);
  });
  await client.connect();
  return client;
}

/**
 * 取得整個專案共用的 Redis client，只能在伺服器端使用
 * 第一次呼叫時才建立連線；建立失敗（例如未設定 REDIS_URL）會清掉快取，下一次呼叫重新嘗試，不會一直拿到同一個失敗結果
 * Redis 連不上時最多等 2 秒就拋出錯誤；client 仍在背景重試，連上後的呼叫會直接成功
 * @returns 已連線的 Redis client
 * @throws 未設定 REDIS_URL、網址格式不正確，或等待連線逾時時拋出錯誤
 */
export async function getRedisClient(): Promise<RedisClientType> {
  if (!globalForRedis.redisClientPromise) {
    globalForRedis.redisClientPromise = createRedisClient().catch((error: unknown) => {
      globalForRedis.redisClientPromise = undefined;
      throw error;
    });
  }

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("等待 Redis 連線逾時")), REDIS_TIMEOUT_MILLISECONDS);
  });
  try {
    // race：兩個 Promise 誰先有結果就用誰的
    return await Promise.race([globalForRedis.redisClientPromise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
