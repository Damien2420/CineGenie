"use client";

import { useActionState } from "react";
import { TextField } from "@/components/text-field";
import { login } from "@/lib/auth/actions";

/**
 * 登入表單：送出後由 login 檢查帳密，失敗時顯示錯誤
 * @returns Email、密碼兩個欄位與送出按鈕
 */
export function LoginForm() {
  const [state, formAction, isPending] = useActionState(login, null);

  return (
    <form action={formAction} className="mt-6 flex flex-col gap-4">
      {state?.formError && (
        <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {state.formError}
        </p>
      )}
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={state?.values.email}
        errors={state?.fieldErrors?.email}
      />
      <TextField
        label="密碼"
        name="password"
        type="password"
        autoComplete="current-password"
        errors={state?.fieldErrors?.password}
      />
      <button
        type="submit"
        disabled={isPending}
        className="rounded bg-gray-900 px-4 py-2 text-white hover:bg-gray-700 disabled:opacity-50"
      >
        {isPending ? "登入中…" : "登入"}
      </button>
    </form>
  );
}
