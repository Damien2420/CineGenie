"use client"; // useActionState 只能在 Client Component 使用

import { useActionState } from "react";
import { TextField } from "@/components/text-field";
import { register } from "@/lib/auth/actions";

/**
 * 註冊表單：送出後由 register 驗證並建立帳號，失敗時在各欄位下方或表單上方顯示錯誤
 * @returns 名稱、Email、密碼三個欄位與送出按鈕
 */
export function RegisterForm() {
  const [state, formAction, isPending] = useActionState(register, null);

  return (
    <form action={formAction} className="mt-6 flex flex-col gap-4">
      {state?.formError && (
        <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {state.formError}
        </p>
      )}
      <TextField
        label="名稱"
        name="name"
        autoComplete="nickname"
        defaultValue={state?.values.name}
        errors={state?.fieldErrors?.name}
      />
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={state?.values.email}
        errors={state?.fieldErrors?.email}
      />
      <TextField
        label="密碼（至少 8 個字）"
        name="password"
        type="password"
        autoComplete="new-password"
        errors={state?.fieldErrors?.password}
      />
      <button
        type="submit"
        disabled={isPending}
        className="rounded bg-gray-900 px-4 py-2 text-white hover:bg-gray-700 disabled:opacity-50"
      >
        {isPending ? "註冊中…" : "註冊"}
      </button>
    </form>
  );
}
