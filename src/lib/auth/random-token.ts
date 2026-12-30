import { createHash, randomBytes } from "node:crypto";

/** token 隨機位元組長度：32 位元組 = 256 位元 */
const TOKEN_LENGTH_BYTES = 32;

/**
 * 計算 token 的 SHA-256 雜湊，Redis 只存雜湊不存原文
 * token 本身是 256 位元的隨機值，無法用猜的，所以用快速的 SHA-256 就夠，不需要像密碼一樣用 scrypt
 * @param token token 原文
 * @returns 十六進位雜湊字串
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * 產生一顆新的隨機 token 與它的雜湊
 * @returns token 原文（交給使用者，可以直接放進 cookie 或網址）與雜湊（存進 Redis）
 */
export function generateToken(): { token: string; tokenHash: string } {
  const token = randomBytes(TOKEN_LENGTH_BYTES).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}
