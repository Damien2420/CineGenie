import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_TOKEN_TTL_SECONDS, signAccessToken, verifyAccessToken } from "@/lib/auth/access-token";
import { REFRESH_TOKEN_TTL_SECONDS, rotateRefreshToken, type RotationResult } from "@/lib/auth/refresh-token-store";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE, buildTokenCookieOptions } from "@/lib/auth/session";

/**
 * 在頁面渲染前執行：access token 過期時，用 refresh token 換一組新的
 * Server Component 不能寫 cookie，所以換發只能在這裡做
 * 這裡不判斷頁面需不需要登入，由各頁面自己用 getCurrentUser 檢查
 * @param request 瀏覽器送來的請求
 * @returns 繼續往頁面走的回應；有換發時帶著新的 cookie
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  if (!refreshToken) {
    return NextResponse.next();
  }

  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (accessToken && (await verifyAccessToken(accessToken))) {
    return NextResponse.next();
  }

  let rotation: RotationResult;
  try {
    rotation = await rotateRefreshToken(refreshToken);
  } catch (error) {
    // Redis 故障：不換發也不動 cookie，讓請求繼續走到頁面
    // 頁面會把過期的 access token 當成未登入；cookie 還在，Redis 恢復後就能換發，不用重新登入
    console.error("無法換發 token", error);
    return NextResponse.next();
  }

  if (rotation.status === "reused") {
    // 刪掉 cookies：revoked 標記還在，留著 cookie 的話，之後每個請求都會再撤銷一次該使用者的所有登入
    const response = NextResponse.next();
    response.cookies.delete(ACCESS_TOKEN_COOKIE);
    response.cookies.delete(REFRESH_TOKEN_COOKIE);
    return response;
  }
  if (rotation.status === "invalid") {
    // 不刪 cookie：這個回應可能比「重新登入」的回應晚到，刪除會把剛寫入的新 cookie 一起清掉
    return NextResponse.next();
  }

  const newAccessToken = await signAccessToken(rotation.userId);

  // 改寫請求的 cookie：讓這一次的頁面渲染就能讀到新 token
  request.cookies.set(ACCESS_TOKEN_COOKIE, newAccessToken);
  request.cookies.set(REFRESH_TOKEN_COOKIE, rotation.refreshToken);
  const response = NextResponse.next({ request: { headers: request.headers } });

  // 寫進回應的 cookie：讓瀏覽器存起來，下一次請求使用
  response.cookies.set(ACCESS_TOKEN_COOKIE, newAccessToken, buildTokenCookieOptions(ACCESS_TOKEN_TTL_SECONDS));
  response.cookies.set(
    REFRESH_TOKEN_COOKIE,
    rotation.refreshToken,
    buildTokenCookieOptions(REFRESH_TOKEN_TTL_SECONDS),
  );
  return response;
}

export const config = {
  // 排除 Next.js 產生的靜態檔案、最佳化後的圖片與 favicon，它們不需要登入狀態；
  // public/ 裡的檔案沒有排除，仍會執行
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
