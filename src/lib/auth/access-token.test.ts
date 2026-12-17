import { CompactSign, SignJWT, jwtVerify } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { ACCESS_TOKEN_TTL_SECONDS, signAccessToken, verifyAccessToken } from "./access-token";

// 把 jose 的 jwtVerify 包成 vi.fn：預設仍呼叫真正的 jwtVerify，個別測試可以改成丟出指定錯誤
vi.mock("jose", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jose")>();
  return { ...actual, jwtVerify: vi.fn(actual.jwtVerify) };
});

/** 測試用密鑰：剛好 32 個字元 */
const TEST_SECRET = "test-secret-0123456789abcdefghij";

/** 測試用密鑰的位元組格式，用來直接以 jose 製作各種不合規的 token */
const TEST_SECRET_KEY = new TextEncoder().encode(TEST_SECRET);

const USER_ID = "0193a5e2-7c4b-7d8e-9f01-23456789abcd";

/** verifyAccessToken 記錄驗證失敗時用的訊息 */
const WARNING_MESSAGE = "access token 驗證失敗";

/**
 * 把物件編成 JWT 的一段（base64url 格式的 JSON）
 * @param value 要編碼的 header 或 payload
 * @returns base64url 字串
 */
function encodeSegment(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** 各種「token 無效」的情況：都要回傳 null，並記錄 jose 的錯誤代碼 */
const invalidTokenCases = [
  {
    name: "竄改 payload，簽章對不上",
    expectedCode: "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
    createToken: async () => {
      const [header, , signature] = (await signAccessToken(USER_ID)).split(".");
      return `${header}.${encodeSegment({ sub: "attacker-id" })}.${signature}`;
    },
  },
  {
    name: "用別的密鑰簽的 token",
    expectedCode: "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
    createToken: async () =>
      new SignJWT()
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(USER_ID)
        .setExpirationTime("15m")
        .sign(new TextEncoder().encode("another-secret-0123456789abcdefg")),
  },
  {
    name: "不是 header.payload.signature 三段",
    expectedCode: "ERR_JWS_INVALID",
    createToken: async () => "not-a-jwt",
  },
  {
    name: "簽章正確但 payload 不是 JSON 物件",
    expectedCode: "ERR_JWT_INVALID",
    createToken: async () =>
      new CompactSign(new TextEncoder().encode("hello")).setProtectedHeader({ alg: "HS256" }).sign(TEST_SECRET_KEY),
  },
  {
    name: "用允許清單以外的演算法 HS512 簽",
    expectedCode: "ERR_JOSE_ALG_NOT_ALLOWED",
    createToken: async () =>
      new SignJWT().setProtectedHeader({ alg: "HS512" }).setSubject(USER_ID).setExpirationTime("15m").sign(TEST_SECRET_KEY),
  },
  {
    name: "alg 為 none 的無簽章 token",
    expectedCode: "ERR_JOSE_ALG_NOT_ALLOWED",
    createToken: async () => `${encodeSegment({ alg: "none" })}.${encodeSegment({ sub: USER_ID })}.`,
  },
  {
    name: "nbf（生效時間）在未來",
    expectedCode: "ERR_JWT_CLAIM_VALIDATION_FAILED",
    createToken: async () =>
      new SignJWT()
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(USER_ID)
        .setNotBefore("1h")
        .setExpirationTime("2h")
        .sign(TEST_SECRET_KEY),
  },
  {
    name: "header 的 crit 帶了不認得的擴充參數",
    expectedCode: "ERR_JOSE_NOT_SUPPORTED",
    createToken: async () =>
      `${encodeSegment({ alg: "HS256", crit: ["custom"], custom: true })}.${encodeSegment({ sub: USER_ID })}.c2lnbmF0dXJl`,
  },
];

describe("access token", () => {
  let warnSpy: MockInstance<typeof console.warn>;

  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", TEST_SECRET);
    // 監看 console.warn，同時讓它不要真的印到測試輸出
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("簽發的 token 可以驗證並取回使用者 id", async () => {
    const token = await signAccessToken(USER_ID);

    expect(token.split(".")).toHaveLength(3);
    await expect(verifyAccessToken(token)).resolves.toBe(USER_ID);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("超過效期的 token，回傳 null 且不記錄（過期是常態）", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T09:00:00Z"));
    const token = await signAccessToken(USER_ID);

    vi.setSystemTime(new Date(Date.now() + (ACCESS_TOKEN_TTL_SECONDS + 1) * 1000));

    await expect(verifyAccessToken(token)).resolves.toBeNull();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each(invalidTokenCases)("$name：回傳 null 並記錄 $expectedCode", async ({ createToken, expectedCode }) => {
    const token = await createToken();

    await expect(verifyAccessToken(token)).resolves.toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(WARNING_MESSAGE, expectedCode);
  });

  it("jose 以外的錯誤（程式或設定有誤）往上拋，不當成未登入", async () => {
    const programmingError = new TypeError("Key for the HS256 algorithm must be one of type CryptoKey, KeyObject, JSON Web Key, or Uint8Array.");
    vi.mocked(jwtVerify).mockRejectedValueOnce(programmingError);

    await expect(verifyAccessToken(await signAccessToken(USER_ID))).rejects.toBe(programmingError);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("JWT_SECRET 太短時直接丟出錯誤，不當成未登入", async () => {
    vi.stubEnv("JWT_SECRET", "too-short");

    await expect(signAccessToken(USER_ID)).rejects.toThrow("JWT_SECRET");
    await expect(verifyAccessToken("any.token.value")).rejects.toThrow("JWT_SECRET");
  });
});
