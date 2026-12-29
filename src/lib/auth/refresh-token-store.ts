import { createHash, randomBytes } from "node:crypto";
import { getRedisClient } from "@/lib/redis";

/** refresh token 有效秒數（30 天）；設定 cookie 的 maxAge 時也要用同一個值 */
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * 輪替寬限期（秒）：同一顆舊 token 在這段時間內再被拿來換發，視為並發請求（例如同時開兩個分頁），
 * 回傳同一顆新 token，而不是當成被盜用
 */
const ROTATION_GRACE_SECONDS = 30;

/** token 隨機位元組長度：32 位元組 = 256 位元 */
const TOKEN_LENGTH_BYTES = 32;

/** Redis key 命名集中在這裡，避免各處手寫字串打錯 */
const redisKeys = {
  /** 有效的 refresh token → userId */
  refresh: (tokenHash: string) => `refresh:${tokenHash}`,
  /** 已輪替的舊 token → 換到的新 token（只保留寬限期） */
  rotated: (tokenHash: string) => `rotated:${tokenHash}`,
  /** 已輪替的舊 token → userId（從輪替時起保留 30 天，一定涵蓋舊 token 原本的效期，用來偵測重用） */
  revoked: (tokenHash: string) => `revoked:${tokenHash}`,
  /** 使用者的 token 雜湊集合，全部撤銷時用；自然過期的 token 不會從集合移除，不能拿來計算登入裝置數 */
  userTokens: (userId: string) => `user-refresh:${userId}`,
};

/** rotateRefreshToken 的結果：用 status 區分三種情況 */
export type RotationResult =
  | { status: "rotated"; userId: string; refreshToken: string }
  | { status: "reused" }
  | { status: "invalid" };

/** 寬限期內記錄的換發結果 */
type RotatedRecord = { userId: string; refreshToken: string };

/**
 * 計算 token 的 SHA-256 雜湊，Redis 只存雜湊不存原文
 * token 本身是 256 位元的隨機值，無法用猜的，所以用快速的 SHA-256 就夠，不需要像密碼一樣用 scrypt
 * @param token refresh token 原文
 * @returns 十六進位雜湊字串
 */
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * 產生一顆新的 refresh token 與它的雜湊
 * @returns token 原文（交給瀏覽器）與雜湊（存進 Redis）
 */
function generateToken(): { token: string; tokenHash: string } {
  const token = randomBytes(TOKEN_LENGTH_BYTES).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

/**
 * 登入成功時簽發 refresh token
 * @param userId 使用者 id
 * @returns refresh token 原文，要放進 httpOnly cookie
 */
export async function issueRefreshToken(userId: string): Promise<string> {
  const client = await getRedisClient();
  const { token, tokenHash } = generateToken();

  await client
    .multi()
    .set(redisKeys.refresh(tokenHash), userId, { expiration: { type: "EX", value: REFRESH_TOKEN_TTL_SECONDS } })
    .sAdd(redisKeys.userTokens(userId), tokenHash)
    // 集合的效期跟著最新的 token 延長，使用者 30 天沒有登入或換發，就整個自動消失
    .expire(redisKeys.userTokens(userId), REFRESH_TOKEN_TTL_SECONDS)
    .exec();

  return token;
}

/**
 * 用舊的 refresh token 換一顆新的（輪替），並偵測重用
 * 流程：
 * 1. 舊 token 有效：用 SET NX 搶下「輪替權」，搶到的請求負責換發；沒搶到代表有並發請求先換了，直接沿用它的結果
 * 2. 舊 token 已輪替、還在寬限期：回傳同一顆新 token
 * 3. 舊 token 已輪替、超過寬限期：代表有人拿著被換掉的 token 回來，可能被盜用，撤銷該使用者所有 token
 * 4. 其他（過期、登出、亂填）：無效
 * @param refreshToken 瀏覽器 cookie 裡的 refresh token 原文
 * @returns 換發結果，見 RotationResult
 */
export async function rotateRefreshToken(refreshToken: string): Promise<RotationResult> {
  const client = await getRedisClient();
  const oldHash = hashToken(refreshToken);

  const userId = await client.get(redisKeys.refresh(oldHash));
  if (userId) {
    const { token: newToken, tokenHash: newHash } = generateToken();
    const record: RotatedRecord = { userId, refreshToken: newToken };

    // NX：key 不存在才寫入，Redis 保證多個請求同時執行時只有一個會成功，等於一把鎖
    // 先寫 rotated 再刪舊 token，任何時間點舊 token 不是「有效」就是「已輪替」，並發請求不會看到中間狀態
    const claimed = await client.set(redisKeys.rotated(oldHash), JSON.stringify(record), {
      condition: "NX",
      expiration: { type: "EX", value: ROTATION_GRACE_SECONDS },
    });

    if (claimed === "OK") {
      // MULTI：以下指令包成一個交易一起執行，不會只做一半
      await client
        .multi()
        .del(redisKeys.refresh(oldHash))
        .set(redisKeys.refresh(newHash), userId, { expiration: { type: "EX", value: REFRESH_TOKEN_TTL_SECONDS } })
        .set(redisKeys.revoked(oldHash), userId, { expiration: { type: "EX", value: REFRESH_TOKEN_TTL_SECONDS } })
        .sRem(redisKeys.userTokens(userId), oldHash)
        .sAdd(redisKeys.userTokens(userId), newHash)
        .expire(redisKeys.userTokens(userId), REFRESH_TOKEN_TTL_SECONDS)
        .exec();
      return { status: "rotated", userId, refreshToken: newToken };
    }
  }

  const rotated = await client.get(redisKeys.rotated(oldHash));
  if (rotated) {
    const record = JSON.parse(rotated) as RotatedRecord;
    return { status: "rotated", userId: record.userId, refreshToken: record.refreshToken };
  }

  const revokedUserId = await client.get(redisKeys.revoked(oldHash));
  if (revokedUserId) {
    await revokeAllRefreshTokens(revokedUserId);
    return { status: "reused" };
  }

  return { status: "invalid" };
}

/**
 * 登出時撤銷單一 refresh token
 * 不寫 revoked 標記：登出後的 token 再出現只算無效，不算盜用
 * @param refreshToken 要撤銷的 refresh token 原文
 */
export async function revokeRefreshToken(refreshToken: string): Promise<void> {
  const client = await getRedisClient();
  const tokenHash = hashToken(refreshToken);

  const userId = await client.getDel(redisKeys.refresh(tokenHash));
  if (userId) {
    await client.sRem(redisKeys.userTokens(userId), tokenHash);
  }
}

/**
 * 撤銷使用者所有 refresh token，等於所有裝置登出
 * 目前在偵測到重用時使用，之後實作改密碼、刪除帳號時也要呼叫
 * access token 無法撤銷，最多還能用到它的 15 分鐘效期結束
 * @param userId 使用者 id
 */
export async function revokeAllRefreshTokens(userId: string): Promise<void> {
  const client = await getRedisClient();
  const tokenHashes = await client.sMembers(redisKeys.userTokens(userId));

  const transaction = client.multi().del(redisKeys.userTokens(userId));
  for (const tokenHash of tokenHashes) {
    transaction.del(redisKeys.refresh(tokenHash));
  }
  await transaction.exec();
}
