import { cookies } from "next/headers";
import { cache } from "react";
import { ACCESS_TOKEN_TTL_SECONDS, signAccessToken, verifyAccessToken } from "./access-token";
import { REFRESH_TOKEN_TTL_SECONDS, issueRefreshToken, revokeRefreshToken } from "./refresh-token-store";

export const ACCESS_TOKEN_COOKIE = "access_token";

export const REFRESH_TOKEN_COOKIE = "refresh_token";

/**
 * 產生 token cookie 的設定
 * @param maxAgeSeconds cookie 存活秒數，要和 token 本身的效期一致
 * @returns 傳給 cookies().set 或 NextResponse.cookies.set 的選項
 */
export function buildTokenCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    // 整個網站都會帶這個 cookie，proxy 在每個頁面都要讀得到
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

/**
 * 登入或註冊成功後建立登入狀態：簽發兩種 token 並寫進 cookie
 * @param userId 登入的使用者 id
 */
export async function startSession(userId: string): Promise<void> {
  // 兩個 token 互不相依，同時產生
  const [accessToken, refreshToken] = await Promise.all([signAccessToken(userId), issueRefreshToken(userId)]);

  const cookieStore = await cookies();
  cookieStore.set(ACCESS_TOKEN_COOKIE, accessToken, buildTokenCookieOptions(ACCESS_TOKEN_TTL_SECONDS));
  cookieStore.set(REFRESH_TOKEN_COOKIE, refreshToken, buildTokenCookieOptions(REFRESH_TOKEN_TTL_SECONDS));
}

/**
 * 登出：撤銷 refresh token 並刪除兩個 cookie
 * access token 無法撤銷，但 cookie 刪掉後瀏覽器就不會再送出它
 * 只能在 Server Action 或 Route Handler 呼叫
 */
export async function endSession(): Promise<void> {
  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(REFRESH_TOKEN_COOKIE)?.value;

  if (refreshToken) {
    try {
      await revokeRefreshToken(refreshToken);
    } catch (error) {
      // Redis 故障也要繼續刪 cookie，這個瀏覽器才會登出；代價是這個 token 在 Redis 裡會留到過期（最多 30 天）
      console.error("登出時無法撤銷 refresh token", error);
    }
  }
  cookieStore.delete(ACCESS_TOKEN_COOKIE);
  cookieStore.delete(REFRESH_TOKEN_COOKIE);
}

/**
 * 從 access token cookie 取得目前登入的使用者 id
 * 用 React 的 cache 包起來：同一次頁面渲染中多個元件呼叫，只會驗證一次 token
 * 這裡不負責換發：access token 過期時由 proxy 先換好，再交給頁面
 * @returns 已登入時回傳使用者 id，未登入或 token 無效時回傳 null
 */
export const getCurrentUserId = cache(async (): Promise<string | null> => {
  const accessToken = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;
  // 沒有 cookie 就是未登入，不必拿空字串去驗證（驗證必定失敗，還會多一筆無意義的 log）
  if (!accessToken) {
    return null;
  }
  return verifyAccessToken(accessToken);
});
