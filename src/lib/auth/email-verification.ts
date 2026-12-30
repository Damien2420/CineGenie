import { sendMail } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import { consumeVerificationToken, issueVerificationToken } from "./email-verification-store";

/**
 * 產生驗證連結並寄到使用者的信箱
 * 信裡不放使用者填的名稱：否則有人能用別人的 Email 註冊、把廣告寫在名稱裡，利用我們的網站寄出去
 * @param userId 要驗證信箱的使用者 id
 * @param email 收件的 Email
 * @throws 未設定 APP_URL，或 Redis、寄信伺服器故障時拋出錯誤
 */
export async function sendVerificationEmail(userId: string, email: string): Promise<void> {
  // 網站根網址用設定的，不從請求的 Host 標頭取得：Host 可以偽造，會讓信裡的連結指向別人的網站
  const appUrl = process.env.APP_URL;
  if (!appUrl) {
    throw new Error("缺少環境變數 APP_URL，請參考 .env.example 設定 .env");
  }

  const verificationUrl = new URL("/verify-email", appUrl);
  verificationUrl.searchParams.set("token", await issueVerificationToken(userId));

  await sendMail({
    to: email,
    subject: "確認你的 CineGenie 信箱",
    text: `請打開下面的連結，確認這是你的信箱。連結 24 小時內有效。\n\n${verificationUrl}\n\n如果你沒有註冊 CineGenie，請忽略這封信。`,
  });
}

/**
 * 用驗證連結裡的 token 完成信箱驗證
 * @param token 驗證連結裡的 token 原文
 * @returns 驗證成功時回傳 true；連結過期、已經用過或亂填時回傳 false
 * @throws Redis 或資料庫故障時拋出錯誤；如果 token 已經用掉才故障，使用者要重寄一封新的驗證信
 */
export async function verifyEmail(token: string): Promise<boolean> {
  const userId = await consumeVerificationToken(token);
  if (!userId) {
    return false;
  }

  await prisma.user.update({ where: { id: userId }, data: { emailVerified: true } });
  return true;
}
