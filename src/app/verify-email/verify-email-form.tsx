"use client"; // useActionState 只能在 Client Component 使用

import Link from "next/link";
import { useActionState } from "react";
import { confirmEmail } from "@/lib/auth/actions";

/** 確認失敗時顯示的訊息 */
const FAILURE_MESSAGES = {
  invalid: "這個連結已經過期、使用過，或不正確",
  unavailable: "系統暫時無法處理，請稍後再試",
};

/**
 * 確認信箱的表單：按下按鈕後由 confirmEmail 完成驗證，並顯示結果
 * @param props.token 驗證連結裡的 token，放在隱藏欄位一起送出
 * @returns 確認按鈕；驗證成功後改成顯示成功訊息與登入連結
 */
export function VerifyEmailForm({ token }: { token: string }) {
  const [state, formAction, isPending] = useActionState(confirmEmail, null);

  if (state === "verified") {
    return (
      <p role="status" className="mt-6">
        信箱已確認。
        <Link href="/login" className="underline">
          前往登入
        </Link>
      </p>
    );
  }

  return (
    <form action={formAction} className="mt-6 flex flex-col gap-4">
      {state && (
        <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {FAILURE_MESSAGES[state]}
        </p>
      )}
      <p>按下按鈕，確認這是你的信箱。</p>
      <input type="hidden" name="token" value={token} />
      <button
        type="submit"
        disabled={isPending}
        className="rounded bg-gray-900 px-4 py-2 text-white hover:bg-gray-700 disabled:opacity-50"
      >
        {isPending ? "確認中…" : "確認信箱"}
      </button>
    </form>
  );
}
