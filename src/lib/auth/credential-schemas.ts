import * as z from "zod";

const NAME_MAX_LENGTH = 50;

/** Email 規範允許的最大長度 */
const EMAIL_MAX_LENGTH = 254;

const PASSWORD_MIN_LENGTH = 8;

const PASSWORD_MAX_LENGTH = 128;

/**
 * 整串文字都不含控制字元（換行、NUL 等看不見的字元）
 * PostgreSQL 的文字欄位不能存 NUL，沒擋下會變成資料庫錯誤
 */
const NO_CONTROL_CHARACTERS_PATTERN = /^\P{Cc}*$/u;

/** 至少有一個文字（任何語言）或數字，避免名稱只有看不見的字元，畫面上顯示成空白 */
const LETTER_OR_NUMBER_PATTERN = /[\p{L}\p{N}]/u;

/**
 * Email：先去空白、轉小寫，再驗證格式
 * 統一成小寫，Dev@example.com 與 dev@example.com 才會被當成同一個帳號
 */
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Email 格式不正確").max(EMAIL_MAX_LENGTH, "Email 太長"));

/**
 * 註冊與登入共用的密碼規則：只去除前後空白（例如複製貼上時多帶的），中間的空白保留
 * 兩邊必須用同樣的方式整理，否則使用者會登入失敗
 * 除了控制字元，其他符號都允許
 */
const passwordSchema = z
  .string()
  .trim()
  .max(PASSWORD_MAX_LENGTH, `密碼最多 ${PASSWORD_MAX_LENGTH} 個字`)
  .regex(NO_CONTROL_CHARACTERS_PATTERN, "密碼不能包含換行等控制字元");

/** 註冊表單的驗證規則 */
export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "請輸入名稱")
    .max(NAME_MAX_LENGTH, `名稱最多 ${NAME_MAX_LENGTH} 個字`)
    .regex(NO_CONTROL_CHARACTERS_PATTERN, "名稱不能包含換行等控制字元")
    .regex(LETTER_OR_NUMBER_PATTERN, "名稱至少要有一個文字或數字"),
  email: emailSchema,
  password: passwordSchema.min(PASSWORD_MIN_LENGTH, `密碼至少 ${PASSWORD_MIN_LENGTH} 個字`),
});

/**
 * 登入表單的驗證規則；密碼只要求有填，不檢查最短長度（以後調高下限時，舊密碼仍能登入），其餘規則與註冊共用
 */
export const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema.min(1, "請輸入密碼"),
});

/** 通過驗證的註冊資料 */
export type RegisterInput = z.infer<typeof registerSchema>;

/** 通過驗證的登入資料 */
export type LoginInput = z.infer<typeof loginSchema>;
