import { isIP } from "node:net";
import { headers } from "next/headers";

/** 取不到有效 IP 時的代替值；所有取不到的請求會共用同一個計數 */
const UNKNOWN_IP = "unknown";

/**
 * 取得使用者的 IP，用來限制嘗試次數；只能在 Server Component、Server Action 或 Route Handler 呼叫
 *
 * 取 x-forwarded-for 的最後一個值：每一層代理會把它看到的連線 IP 加在最後面，前面的值可能是使用者自己填的
 *
 * 上線前必須確認：這裡假設前面剛好有一層會設定這個標頭的代理。
 * 沒有代理時整個標頭都能偽造，次數限制會被繞過；有多層代理時，最後一個值是代理的 IP，要改成往前取
 * @returns IPv4 或 IPv6 位址；標頭不存在或內容不是 IP 時回傳 "unknown"
 */
export async function getClientIp(): Promise<string> {
  const forwardedFor = (await headers()).get("x-forwarded-for");
  const lastAddress = forwardedFor?.split(",").at(-1)?.trim() ?? "";
  // 內容會變成 Redis key 的一部分，不是 IP 就不採用
  return isIP(lastAddress) ? lastAddress : UNKNOWN_IP;
}
