import { createTransport } from "nodemailer";

/** 寄一封信最多等多久（毫秒）；nodemailer 預設光是連線就會等 2 分鐘，寄信伺服器故障時頁面會卡住 */
const SEND_TIMEOUT_MILLISECONDS = 10_000;

/** 一封純文字信的內容 */
export type MailMessage = {
  to: string;
  subject: string;
  text: string;
};

/**
 * 寄出一封純文字信，只能在伺服器端使用
 * 寄信失敗要不要影響原本的操作，由呼叫端決定
 * @param message 收件人、主旨與內容
 * @returns 寄信伺服器收下信件後完成；不代表信已經送到收件人的信箱
 * @throws 未設定 SMTP_URL 或 MAIL_FROM、寄信伺服器拒收或連不上，或超過 10 秒時拋出錯誤
 */
export async function sendMail({ to, subject, text }: MailMessage): Promise<void> {
  const smtpUrl = process.env.SMTP_URL;
  const mailFrom = process.env.MAIL_FROM;
  if (!smtpUrl || !mailFrom) {
    throw new Error("缺少環境變數 SMTP_URL 或 MAIL_FROM，請參考 .env.example 設定 .env");
  }

  await createTransport(smtpUrl).sendMail({
    from: mailFrom,
    to,
    subject,
    text,
    // 時間到就中斷寄信；中斷時信可能已經被收下，所以不自動重寄，避免寄出兩封
    signal: AbortSignal.timeout(SEND_TIMEOUT_MILLISECONDS),
  });
}
