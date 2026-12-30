import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS_TOKEN_TTL_SECONDS, signAccessToken, verifyAccessToken } from "./access-token";
import { REFRESH_TOKEN_TTL_SECONDS, issueRefreshToken, revokeRefreshToken } from "./refresh-token-store";
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  buildTokenCookieOptions,
  endSession,
  getCurrentUserId,
  startSession,
} from "./session";

// 假的 cookie 儲存區：用 Map 模擬瀏覽器的 cookie，取代 next/headers 的 cookies()
// vi.mock 會被提升到檔案最上方，所以要用 vi.hoisted 先建立這些物件
const { cookieValues, cookieStore } = vi.hoisted(() => {
  const cookieValues = new Map<string, string>();
  const cookieStore = {
    get: vi.fn((name: string) => {
      const value = cookieValues.get(name);
      return value === undefined ? undefined : { name, value };
    }),
    set: vi.fn((name: string, value: string) => {
      cookieValues.set(name, value);
    }),
    delete: vi.fn((name: string) => {
      cookieValues.delete(name);
    }),
  };
  return { cookieValues, cookieStore };
});

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

// 儲存 refresh token 要連 Redis，這裡只測 session 的流程，所以把簽發與撤銷換成假的
vi.mock("./refresh-token-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./refresh-token-store")>();
  return {
    ...actual,
    issueRefreshToken: vi.fn(async () => "refresh-token-from-store"),
    revokeRefreshToken: vi.fn(async () => {}),
  };
});

const USER_ID = "0193a5e2-7c4b-7d8e-9f01-23456789abcd";

describe("session", () => {
  beforeEach(() => {
    cookieValues.clear();
    vi.clearAllMocks();
    vi.stubEnv("JWT_SECRET", "test-secret-0123456789abcdefghij");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("startSession 把兩種 token 寫進 httpOnly cookie，效期與 token 一致", async () => {
    await startSession(USER_ID);

    expect(issueRefreshToken).toHaveBeenCalledWith(USER_ID);
    expect(cookieStore.set).toHaveBeenCalledWith(
      ACCESS_TOKEN_COOKIE,
      expect.any(String),
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/", maxAge: ACCESS_TOKEN_TTL_SECONDS }),
    );
    expect(cookieStore.set).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE,
      "refresh-token-from-store",
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/", maxAge: REFRESH_TOKEN_TTL_SECONDS }),
    );
    // 寫進 cookie 的 access token 可以驗證回同一個使用者
    await expect(verifyAccessToken(cookieValues.get(ACCESS_TOKEN_COOKIE) ?? "")).resolves.toBe(USER_ID);
  });

  it("secure 只在正式環境開啟", () => {
    expect(buildTokenCookieOptions(60).secure).toBe(false);

    vi.stubEnv("NODE_ENV", "production");
    expect(buildTokenCookieOptions(60).secure).toBe(true);
  });

  it("endSession 撤銷 refresh token 並刪除兩個 cookie", async () => {
    cookieValues.set(ACCESS_TOKEN_COOKIE, "some-access-token");
    cookieValues.set(REFRESH_TOKEN_COOKIE, "some-refresh-token");

    await endSession();

    expect(revokeRefreshToken).toHaveBeenCalledWith("some-refresh-token");
    expect(cookieValues.has(ACCESS_TOKEN_COOKIE)).toBe(false);
    expect(cookieValues.has(REFRESH_TOKEN_COOKIE)).toBe(false);
  });

  it("Redis 故障、無法撤銷時，endSession 仍然刪除兩個 cookie", async () => {
    const redisError = new Error("等待 Redis 連線逾時");
    vi.mocked(revokeRefreshToken).mockRejectedValueOnce(redisError);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    cookieValues.set(ACCESS_TOKEN_COOKIE, "some-access-token");
    cookieValues.set(REFRESH_TOKEN_COOKIE, "some-refresh-token");

    await endSession();

    expect(cookieValues.has(ACCESS_TOKEN_COOKIE)).toBe(false);
    expect(cookieValues.has(REFRESH_TOKEN_COOKIE)).toBe(false);
    expect(errorSpy).toHaveBeenCalledWith("登出時無法撤銷 refresh token", redisError);
  });

  it("沒有 refresh token cookie 時，endSession 不呼叫撤銷，cookie 一樣刪除", async () => {
    cookieValues.set(ACCESS_TOKEN_COOKIE, "some-access-token");

    await endSession();

    expect(revokeRefreshToken).not.toHaveBeenCalled();
    expect(cookieStore.delete).toHaveBeenCalledWith(ACCESS_TOKEN_COOKIE);
    expect(cookieStore.delete).toHaveBeenCalledWith(REFRESH_TOKEN_COOKIE);
  });

  it("沒有 access token cookie 時，getCurrentUserId 回傳 null", async () => {
    await expect(getCurrentUserId()).resolves.toBeNull();
  });

  it("access token 有效時，getCurrentUserId 回傳使用者 id", async () => {
    cookieValues.set(ACCESS_TOKEN_COOKIE, await signAccessToken(USER_ID));

    await expect(getCurrentUserId()).resolves.toBe(USER_ID);
  });

  it("access token 無效時，getCurrentUserId 回傳 null", async () => {
    // verifyAccessToken 遇到無效 token 會記錄 warn，這裡不讓它印到測試輸出
    vi.spyOn(console, "warn").mockImplementation(() => {});
    cookieValues.set(ACCESS_TOKEN_COOKIE, "not-a-jwt");

    await expect(getCurrentUserId()).resolves.toBeNull();
  });
});
