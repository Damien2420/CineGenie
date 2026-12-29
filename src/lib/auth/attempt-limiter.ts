import { getRedisClient } from "@/lib/redis";

/** 計數的時間範圍（15 分鐘）：從第一次嘗試開始算，時間到計數就消失 */
const WINDOW_SECONDS = 15 * 60;

/** 時間範圍內，同一個 Email 最多嘗試登入幾次 */
const LOGIN_LIMIT_PER_EMAIL = 5;

/** 時間範圍內，同一個 IP 最多嘗試登入幾次；同公司或學校的人可能共用 IP，所以比 Email 寬 */
const LOGIN_LIMIT_PER_IP = 30;

/** 時間範圍內，同一個 IP 最多嘗試註冊幾次 */
const REGISTRATION_LIMIT_PER_IP = 10;

/** 等待 Redis 的時間上限（毫秒）；第一次連線連不上，或指令送出後沒有回應時，client 會一直等待，不設上限的話頁面會卡住 */
const REDIS_TIMEOUT_MILLISECONDS = 2000;

/** Redis key 命名集中在這裡，避免各處手寫字串打錯 */
const attemptKeys = {
  loginEmail: (email: string) => `login-attempts:email:${email}`,
  loginIp: (clientIp: string) => `login-attempts:ip:${clientIp}`,
  registrationIp: (clientIp: string) => `registration-attempts:ip:${clientIp}`,
};

/**
 * 檢查嘗試次數的結果
 * - allowed：可以繼續
 * - limited：超過次數上限
 * - unavailable：Redis 故障，無法判斷；呼叫端要當成不能繼續，否則故障時限制就失效
 */
export type AttemptResult = "allowed" | "limited" | "unavailable";

/**
 * 把計數加 1，並判斷有沒有超過上限
 * 先加再判斷：INCR 會回傳加完的數字，同時進來的請求各自拿到不同的數字，不會一起通過
 * @param key 計數用的 Redis key
 * @param limit 次數上限
 * @returns 沒超過上限時回傳 true
 */
async function incrementWithinLimit(key: string, limit: number): Promise<boolean> {
  const client = await getRedisClient();
  // MULTI：計數與設定效期一起執行，不會只加了次數卻沒有效期，讓舊的次數一直留著
  const [attemptCount] = await client
    .multi()
    .incr(key)
    // NX：還沒有效期時才設定，後續的嘗試才不會一直延長鎖住的時間
    .expire(key, WINDOW_SECONDS, "NX")
    .execTyped();
  return attemptCount <= limit;
}

/**
 * 執行次數檢查，把 Redis 錯誤與逾時轉成 unavailable
 * @param checkLimits 實際的檢查，沒超過上限時回傳 true
 * @returns 檢查結果，見 AttemptResult
 */
async function runCheck(checkLimits: () => Promise<boolean>): Promise<AttemptResult> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("等待 Redis 逾時")), REDIS_TIMEOUT_MILLISECONDS);
  });

  try {
    // race：兩個 Promise 誰先有結果就用誰的
    return (await Promise.race([checkLimits(), timeout])) ? "allowed" : "limited";
  } catch (error) {
    console.error("無法檢查嘗試次數", error);
    return "unavailable";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 記錄一次登入嘗試，並判斷能不能繼續檢查密碼
 * @param email 通過 loginSchema 整理的 Email（已轉小寫）；用原始輸入的話，改大小寫就能繞過限制
 * @param clientIp 使用者的 IP
 * @returns 檢查結果，見 AttemptResult
 */
export async function recordLoginAttempt(email: string, clientIp: string): Promise<AttemptResult> {
  return runCheck(
    async () =>
      // 先檢查 IP：&& 在左邊是 false 時不會執行右邊，已被擋的 IP 就不能繼續增加別人的 Email 次數
      (await incrementWithinLimit(attemptKeys.loginIp(clientIp), LOGIN_LIMIT_PER_IP)) &&
      (await incrementWithinLimit(attemptKeys.loginEmail(email), LOGIN_LIMIT_PER_EMAIL)),
  );
}

/**
 * 記錄一次註冊嘗試，並判斷能不能繼續建立帳號
 * @param clientIp 使用者的 IP
 * @returns 檢查結果，見 AttemptResult
 */
export async function recordRegistrationAttempt(clientIp: string): Promise<AttemptResult> {
  return runCheck(() => incrementWithinLimit(attemptKeys.registrationIp(clientIp), REGISTRATION_LIMIT_PER_IP));
}

/**
 * 登入成功後清除該 Email 的次數
 * 不清除 IP 的次數：否則攻擊者用自己的帳號登入一次，就能歸零再繼續猜別人的密碼
 * @param email 與 recordLoginAttempt 相同的 Email
 */
export async function clearLoginAttempts(email: string): Promise<void> {
  const client = await getRedisClient();
  await client.del(attemptKeys.loginEmail(email));
}
