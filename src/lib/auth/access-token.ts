import { SignJWT, errors, jwtVerify } from "jose";

/** access token 的簽章演算法：HS256 = HMAC + SHA-256，簽發與驗證共用同一把密鑰 */
const ACCESS_TOKEN_ALGORITHM = "HS256";

/** JWT_SECRET 最短長度；HS256 的密鑰至少要和雜湊輸出一樣長（256 位元 = 32 位元組）才不會變成弱點 */
const MINIMUM_SECRET_LENGTH = 32;

/** access token 有效秒數（15 分鐘）；設定 cookie 的 maxAge 時也要用同一個值 */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/**
 * 讀取環境變數 JWT_SECRET，轉成 jose 需要的位元組格式
 * 每次呼叫都重新讀取，測試才能用 vi.stubEnv 換密鑰
 * @returns 簽章用的密鑰位元組
 * @throws {Error} 缺少 JWT_SECRET 或長度不足 32 個字元
 */
function getSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < MINIMUM_SECRET_LENGTH) {
    throw new Error("環境變數 JWT_SECRET 缺少或少於 32 個字元，請重新產生");
  }
  return new TextEncoder().encode(secret);
}

/**
 * 簽發 access token
 * payload 只放使用者 id（sub）與簽發、到期時間；內容沒有加密，不要放個人資料
 * @param userId 使用者 id，寫進標準欄位 sub（subject）
 * @returns 格式為「header.payload.signature」的 JWT 字串
 */
export async function signAccessToken(userId: string): Promise<string> {
  return new SignJWT()
    .setProtectedHeader({ alg: ACCESS_TOKEN_ALGORITHM })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

/**
 * 驗證 access token 的簽章與效期
 * @param token 從 cookie 取得的 JWT 字串
 * @returns 驗證通過時回傳使用者 id；token 無效（簽章不符、過期、格式錯誤等）時回傳 null
 * @throws {Error} 缺少 JWT_SECRET，或發生 jose 以外的非預期錯誤（代表程式或設定有誤，要讓它爆出來，不能當成「沒登入」靜默帶過）
 */
export async function verifyAccessToken(token: string): Promise<string | null> {
  // 先在 try 外取得密鑰，設定錯誤才不會被下面的 catch 吞掉
  const secretKey = getSecretKey();

  try {
    // 只接受自己簽發用的 HS256
    const { payload } = await jwtVerify(token, secretKey, { algorithms: [ACCESS_TOKEN_ALGORITHM] });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch (error) {
    // jose 的錯誤都繼承 JOSEError，代表「這個 token 無效」；其他錯誤（例如 TypeError）代表程式或設定有問題，往上拋才看得到
    if (!(error instanceof errors.JOSEError)) {
      throw error;
    }
    // 過期是正常情況，不記錄；其他失敗可能是竄改或亂送，只記錯誤代碼，不記 token 原文以免外洩
    if (!(error instanceof errors.JWTExpired)) {
      console.warn("access token 驗證失敗", error.code);
    }
    return null;
  }
}
