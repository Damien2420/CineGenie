"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { getClientIp } from "@/lib/client-ip";
import { clearLoginAttempts, recordLoginAttempt, recordRegistrationAttempt } from "./attempt-limiter";
import { loginSchema, registerSchema } from "./credential-schemas";
import { registerUser, verifyCredentials } from "./credentials";
import { endSession, startSession } from "./session";

/** 註冊與登入表單的狀態；還沒送出過時是 null */
export type AuthFormState = {
  /** 使用者剛才輸入的內容：React 在 action 結束後會清空表單，要靠它填回去；不包含密碼，避免把密碼送回瀏覽器 */
  values: { name?: string; email: string };
  /** 各欄位的錯誤訊息 */
  fieldErrors?: { name?: string[]; email?: string[]; password?: string[] };
  /** 不屬於單一欄位的錯誤訊息 */
  formError?: string;
} | null;

/** 次數檢查沒通過時顯示的訊息 */
const REJECTED_ATTEMPT_MESSAGES = {
  limited: "嘗試次數過多，請 15 分鐘後再試",
  unavailable: "系統暫時無法處理，請稍後再試",
};

/**
 * 從表單取出文字欄位
 * @param formData 表單送出的資料
 * @param fieldName 欄位名稱
 * @returns 欄位內容；沒有這個欄位或內容是檔案時回傳空字串，讓後續驗證顯示該欄位的錯誤
 */
function getTextField(formData: FormData, fieldName: string): string {
  const value = formData.get(fieldName);
  return typeof value === "string" ? value : "";
}

/**
 * 註冊：驗證輸入、建立帳號，成功後直接登入並前往搜尋頁
 * @param previousState 上一次的表單狀態，useActionState 規定要接收，這裡用不到
 * @param formData 表單送出的 name、email、password
 * @returns 失敗時回傳要顯示的錯誤；成功時會轉址，不會回傳
 */
export async function register(previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = { name: getTextField(formData, "name"), email: getTextField(formData, "email") };

  const validation = registerSchema.safeParse({ ...values, password: getTextField(formData, "password") });
  if (!validation.success) {
    return { values, fieldErrors: z.flattenError(validation.error).fieldErrors };
  }

  const attemptResult = await recordRegistrationAttempt(await getClientIp());
  if (attemptResult !== "allowed") {
    return { values, formError: REJECTED_ATTEMPT_MESSAGES[attemptResult] };
  }

  const result = await registerUser(validation.data);
  if (result.status === "email-taken") {
    return { values, fieldErrors: { email: ["這個 Email 已被註冊"] } };
  }

  await startSession(result.userId);
  redirect("/search");
}

/**
 * 登入：檢查 Email 與密碼，成功後前往搜尋頁
 * @param previousState 上一次的表單狀態，useActionState 規定要接收，這裡用不到
 * @param formData 表單送出的 email、password
 * @returns 失敗時回傳要顯示的錯誤；成功時會轉址，不會回傳
 */
export async function login(previousState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = { email: getTextField(formData, "email") };

  const validation = loginSchema.safeParse({ ...values, password: getTextField(formData, "password") });
  if (!validation.success) {
    return { values, fieldErrors: z.flattenError(validation.error).fieldErrors };
  }

  // 用 validation.data 的 Email（已轉小寫）
  const { email } = validation.data;
  const attemptResult = await recordLoginAttempt(email, await getClientIp());
  if (attemptResult !== "allowed") {
    return { values, formError: REJECTED_ATTEMPT_MESSAGES[attemptResult] };
  }

  const userId = await verifyCredentials(validation.data);
  if (!userId) {
    // 不說明是哪一個錯，避免被用來探測哪些 Email 有註冊
    return { values, formError: "Email 或密碼錯誤" };
  }

  await clearLoginAttempts(email);
  await startSession(userId);
  redirect("/search");
}

/** 登出：結束登入狀態並前往登入頁 */
export async function logout(): Promise<void> {
  await endSession();
  redirect("/login");
}
