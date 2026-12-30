import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signAccessToken, verifyAccessToken } from "@/lib/auth/access-token";
import { rotateRefreshToken } from "@/lib/auth/refresh-token-store";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/auth/session";
import { proxy } from "./proxy";

// 換發要連 Redis，這裡只測 proxy 的判斷，所以把換發換成假的
vi.mock("@/lib/auth/refresh-token-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/refresh-token-store")>();
  return { ...actual, rotateRefreshToken: vi.fn() };
});

const USER_ID = "0193a5e2-7c4b-7d8e-9f01-23456789abcd";

/**
 * 建立帶有 cookie 的請求
 * @param cookieValues cookie 名稱與內容
 * @returns 傳給 proxy 的請求
 */
function createRequest(cookieValues: Record<string, string>): NextRequest {
  const cookieHeader = Object.entries(cookieValues)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
  return new NextRequest("http://localhost:3000/search", { headers: { cookie: cookieHeader } });
}

describe("proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("JWT_SECRET", "test-secret-0123456789abcdefghij");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("沒有 refresh token 時不換發", async () => {
    const response = await proxy(createRequest({}));

    expect(rotateRefreshToken).not.toHaveBeenCalled();
    expect(response.cookies.getAll()).toEqual([]);
  });

  it("access token 還有效時不換發", async () => {
    const accessToken = await signAccessToken(USER_ID);

    const response = await proxy(
      createRequest({ [ACCESS_TOKEN_COOKIE]: accessToken, [REFRESH_TOKEN_COOKIE]: "old-refresh" }),
    );

    expect(rotateRefreshToken).not.toHaveBeenCalled();
    expect(response.cookies.getAll()).toEqual([]);
  });

  it("access token 過期時換發，新 token 同時交給瀏覽器和這一次的頁面", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-23T00:00:00Z"));
    const expiredAccessToken = await signAccessToken(USER_ID);
    vi.setSystemTime(new Date("2026-12-23T00:16:00Z"));
    vi.mocked(rotateRefreshToken).mockResolvedValueOnce({
      status: "rotated",
      userId: USER_ID,
      refreshToken: "new-refresh",
    });

    const response = await proxy(
      createRequest({ [ACCESS_TOKEN_COOKIE]: expiredAccessToken, [REFRESH_TOKEN_COOKIE]: "old-refresh" }),
    );

    expect(rotateRefreshToken).toHaveBeenCalledWith("old-refresh");
    const newAccessToken = response.cookies.get(ACCESS_TOKEN_COOKIE)?.value ?? "";
    await expect(verifyAccessToken(newAccessToken)).resolves.toBe(USER_ID);
    expect(response.cookies.get(REFRESH_TOKEN_COOKIE)).toMatchObject({ value: "new-refresh", httpOnly: true });
    // Next.js 用這個內部標頭把改寫後的請求 cookie 交給頁面
    const forwardedCookie = response.headers.get("x-middleware-request-cookie");
    expect(forwardedCookie).toContain(`${ACCESS_TOKEN_COOKIE}=${newAccessToken}`);
    expect(forwardedCookie).toContain(`${REFRESH_TOKEN_COOKIE}=new-refresh`);
  });

  it("access token cookie 已消失、只剩 refresh token 時也會換發", async () => {
    vi.mocked(rotateRefreshToken).mockResolvedValueOnce({
      status: "rotated",
      userId: USER_ID,
      refreshToken: "new-refresh",
    });

    const response = await proxy(createRequest({ [REFRESH_TOKEN_COOKIE]: "old-refresh" }));

    expect(response.cookies.get(REFRESH_TOKEN_COOKIE)?.value).toBe("new-refresh");
  });

  it("偵測到重用時刪除兩個 cookie", async () => {
    vi.mocked(rotateRefreshToken).mockResolvedValueOnce({ status: "reused" });

    const response = await proxy(createRequest({ [REFRESH_TOKEN_COOKIE]: "stolen-refresh" }));

    expect(response.cookies.get(ACCESS_TOKEN_COOKIE)).toMatchObject({ value: "", expires: new Date(0) });
    expect(response.cookies.get(REFRESH_TOKEN_COOKIE)).toMatchObject({ value: "", expires: new Date(0) });
  });

  it("refresh token 無效時不更動 cookie", async () => {
    vi.mocked(rotateRefreshToken).mockResolvedValueOnce({ status: "invalid" });

    const response = await proxy(createRequest({ [REFRESH_TOKEN_COOKIE]: "unknown-refresh" }));

    expect(response.cookies.getAll()).toEqual([]);
  });

  it("Redis 故障、無法換發時，讓請求繼續走到頁面，而且不更動 cookie", async () => {
    const redisError = new Error("等待 Redis 連線逾時");
    vi.mocked(rotateRefreshToken).mockRejectedValueOnce(redisError);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await proxy(createRequest({ [REFRESH_TOKEN_COOKIE]: "valid-refresh" }));

    // x-middleware-next 是 NextResponse.next() 的標記，代表繼續渲染頁面
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.cookies.getAll()).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith("無法換發 token", redisError);
    errorSpy.mockRestore();
  });
});
