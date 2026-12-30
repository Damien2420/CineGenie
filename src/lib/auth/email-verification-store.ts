import { getRedisClient } from "@/lib/redis";
import { generateToken, hashToken } from "./random-token";

/** 驗證連結的有效秒數（24 小時） */
const VERIFICATION_TOKEN_TTL_SECONDS = 24 * 60 * 60;

/**
 * 驗證 token 在 Redis 的 key，對應的值是 userId
 * @param tokenHash token 的雜湊
 * @returns Redis key
 */
function buildVerificationKey(tokenHash: string): string {
  return `email-verification:${tokenHash}`;
}

/**
 * 產生驗證信箱用的 token
 * @param userId 要驗證信箱的使用者 id
 * @returns token 原文，要放進驗證信的連結
 */
export async function issueVerificationToken(userId: string): Promise<string> {
  const client = await getRedisClient();
  const { token, tokenHash } = generateToken();

  await client.set(buildVerificationKey(tokenHash), userId, {
    expiration: { type: "EX", value: VERIFICATION_TOKEN_TTL_SECONDS },
  });
  return token;
}

/**
 * 使用驗證 token：有效時取得使用者 id，並讓這顆 token 失效
 * @param token 驗證連結裡的 token 原文
 * @returns 有效時回傳使用者 id；過期、已經用過或亂填時回傳 null
 */
export async function consumeVerificationToken(token: string): Promise<string | null> {
  const client = await getRedisClient();
  // GETDEL：讀取與刪除是同一個指令，兩個請求同時使用同一顆 token 時，只有一個拿得到 userId
  return client.getDel(buildVerificationKey(hashToken(token)));
}
