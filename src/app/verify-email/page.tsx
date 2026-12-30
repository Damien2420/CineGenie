import { VerifyEmailForm } from "./verify-email-form";

/**
 * 確認信箱頁：驗證信裡的連結會打開這一頁
 * 打開頁面不會完成驗證，要按下按鈕才會：有些信箱會自動打開信裡的連結做安全掃描，不能讓它代替使用者完成驗證
 * @param props Next 傳入的頁面參數，網址的 `token` 是驗證 token
 * @returns 確認信箱的按鈕
 */
export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const { token } = await searchParams;

  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-6 py-10">
      <h1 className="text-2xl font-bold">確認信箱</h1>
      <VerifyEmailForm token={typeof token === "string" ? token : ""} />
    </main>
  );
}
