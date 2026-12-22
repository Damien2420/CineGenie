import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema } from "./credential-schemas";

const VALID_REGISTER_INPUT = { name: "Dev", email: "dev@example.com", password: "password123" };

describe("registerSchema", () => {
  it("整理名稱與 Email 的空白，並把 Email 轉成小寫", () => {
    const result = registerSchema.parse({ ...VALID_REGISTER_INPUT, name: " Dev ", email: " Dev@Example.com " });

    expect(result).toEqual(VALID_REGISTER_INPUT);
  });

  it("去除密碼前後的空白，保留中間的空白", () => {
    const result = registerSchema.parse({ ...VALID_REGISTER_INPUT, password: "  my cat is cute  " });

    expect(result.password).toBe("my cat is cute");
  });

  it.each([
    { reason: "名稱只有空白", input: { name: "   " } },
    { reason: "名稱超過 50 字", input: { name: "a".repeat(51) } },
    { reason: "Email 格式錯誤", input: { email: "not-an-email" } },
    { reason: "Email 超過 254 字", input: { email: `${"a".repeat(250)}@example.com` } },
    { reason: "密碼少於 8 字", input: { password: "a".repeat(7) } },
    { reason: "密碼去除空白後少於 8 字", input: { password: `  ${"a".repeat(7)}  ` } },
    { reason: "密碼超過 128 字", input: { password: "a".repeat(129) } },
    { reason: "名稱只有看不見的零寬字元", input: { name: "\u200b" } },
    { reason: "名稱只有符號", input: { name: "!!!" } },
    { reason: "名稱含 NUL", input: { name: "De\u0000v" } },
    { reason: "名稱含換行", input: { name: "De\nv" } },
    { reason: "密碼含 NUL", input: { password: "pass\u0000word" } },
    // FormData 沒有這個欄位時，get() 會回傳 null
    { reason: "缺少密碼欄位", input: { password: null } },
  ])("$reason 時驗證失敗", ({ input }) => {
    expect(registerSchema.safeParse({ ...VALID_REGISTER_INPUT, ...input }).success).toBe(false);
  });

  it.each(["小明", "O'Brien", "Daniel 01", "007"])("名稱可以是 %s", (name) => {
    expect(registerSchema.parse({ ...VALID_REGISTER_INPUT, name }).name).toBe(name);
  });

  it("密碼允許控制字元以外的所有符號", () => {
    const password = `' OR '1'='1' --<b>!@#$%^&*()"\`;\\`;

    expect(registerSchema.parse({ ...VALID_REGISTER_INPUT, password }).password).toBe(password);
  });

  it.each([8, 128])("密碼剛好 %i 字時通過", (length) => {
    expect(registerSchema.safeParse({ ...VALID_REGISTER_INPUT, password: "a".repeat(length) }).success).toBe(true);
  });
});

describe("loginSchema", () => {
  it("不檢查密碼最短長度，讓舊密碼仍能登入", () => {
    expect(loginSchema.safeParse({ email: "dev@example.com", password: "short" }).success).toBe(true);
  });

  it("和註冊一樣去除密碼前後的空白", () => {
    expect(loginSchema.parse({ email: "dev@example.com", password: "  my cat is cute  " }).password).toBe(
      "my cat is cute",
    );
  });

  it.each(["", "   ", "pass\u0000word"])("密碼是 %j 時驗證失敗", (password) => {
    expect(loginSchema.safeParse({ email: "dev@example.com", password }).success).toBe(false);
  });
});
