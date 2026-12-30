import { beforeEach, describe, expect, it, vi } from "vitest";
import { confirmEmail, login, logout, register } from "./actions";
import { clearLoginAttempts, recordLoginAttempt, recordRegistrationAttempt } from "./attempt-limiter";
import { registerUser, verifyCredentials } from "./credentials";
import { sendVerificationEmail, verifyEmail } from "./email-verification";
import { endSession, startSession } from "./session";

vi.mock("@/lib/client-ip", () => ({ getClientIp: async () => "203.0.113.10" }));
vi.mock("./attempt-limiter", () => ({
  clearLoginAttempts: vi.fn(),
  recordLoginAttempt: vi.fn(),
  recordRegistrationAttempt: vi.fn(),
}));
vi.mock("./credentials", () => ({ registerUser: vi.fn(), verifyCredentials: vi.fn() }));
vi.mock("./email-verification", () => ({ sendVerificationEmail: vi.fn(), verifyEmail: vi.fn() }));
vi.mock("./session", () => ({ startSession: vi.fn(), endSession: vi.fn() }));
// 真正的 redirect 會拋出錯誤來中斷執行，假的也照做，並把網址放進訊息方便檢查
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`轉址到 ${path}`);
  },
}));

const USER_ID = "0193a5e2-7c4b-7d8e-9f01-23456789abcd";

/**
 * 建立測試用的表單資料
 * @param fields 欄位名稱與內容
 * @returns 可以直接傳給 Server Action 的 FormData
 */
function buildFormData(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [fieldName, value] of Object.entries(fields)) {
    formData.set(fieldName, value);
  }
  return formData;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(recordLoginAttempt).mockResolvedValue("allowed");
  vi.mocked(recordRegistrationAttempt).mockResolvedValue("allowed");
});

/** 不能繼續處理的兩種情況與對應的訊息，註冊和登入共用 */
const rejectedAttemptCases = [
  { attemptResult: "limited", expectedMessage: "嘗試次數過多，請 15 分鐘後再試" },
  { attemptResult: "unavailable", expectedMessage: "系統暫時無法處理，請稍後再試" },
] as const;

describe("register", () => {
  const VALID_FIELDS = { name: "小明", email: "dev@example.com", password: "password123" };

  it("成功時寄出驗證信、登入並前往搜尋頁", async () => {
    vi.mocked(registerUser).mockResolvedValueOnce({ status: "created", userId: USER_ID });

    await expect(register(null, buildFormData(VALID_FIELDS))).rejects.toThrow("轉址到 /search");
    expect(registerUser).toHaveBeenCalledWith(VALID_FIELDS);
    expect(sendVerificationEmail).toHaveBeenCalledWith(USER_ID, "dev@example.com");
    expect(startSession).toHaveBeenCalledWith(USER_ID);
  });

  it("驗證信寄不出去時，仍然完成註冊", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(registerUser).mockResolvedValueOnce({ status: "created", userId: USER_ID });
    vi.mocked(sendVerificationEmail).mockRejectedValueOnce(new Error("寄信伺服器故障"));

    await expect(register(null, buildFormData(VALID_FIELDS))).rejects.toThrow("轉址到 /search");
    expect(startSession).toHaveBeenCalledWith(USER_ID);
  });

  it("輸入不合規則時回傳欄位錯誤，不建立帳號，也不把密碼送回瀏覽器", async () => {
    const state = await register(null, buildFormData({ ...VALID_FIELDS, password: "short" }));

    expect(state).toEqual({
      values: { name: "小明", email: "dev@example.com" },
      fieldErrors: { password: ["密碼至少 8 個字"] },
    });
    expect(registerUser).not.toHaveBeenCalled();
  });

  it("沒有任何欄位時，每一欄都有錯誤訊息", async () => {
    const state = await register(null, new FormData());

    expect(Object.keys(state?.fieldErrors ?? {}).sort()).toEqual(["email", "name", "password"]);
  });

  it("Email 已被註冊時顯示在 Email 欄位，而且不登入", async () => {
    vi.mocked(registerUser).mockResolvedValueOnce({ status: "email-taken" });

    const state = await register(null, buildFormData(VALID_FIELDS));

    expect(state?.fieldErrors).toEqual({ email: ["這個 Email 已被註冊"] });
    expect(sendVerificationEmail).not.toHaveBeenCalled();
    expect(startSession).not.toHaveBeenCalled();
  });

  it.each(rejectedAttemptCases)(
    "次數檢查結果是 $attemptResult 時顯示訊息，而且不建立帳號",
    async ({ attemptResult, expectedMessage }) => {
      vi.mocked(recordRegistrationAttempt).mockResolvedValue(attemptResult);

      await expect(register(null, buildFormData(VALID_FIELDS))).resolves.toEqual({
        values: { name: "小明", email: "dev@example.com" },
        formError: expectedMessage,
      });
      expect(registerUser).not.toHaveBeenCalled();
    },
  );
});

describe("login", () => {
  const VALID_FIELDS = { email: "dev@example.com", password: "password123" };

  it("成功時登入並前往搜尋頁", async () => {
    vi.mocked(verifyCredentials).mockResolvedValueOnce(USER_ID);

    await expect(login(null, buildFormData(VALID_FIELDS))).rejects.toThrow("轉址到 /search");
    expect(startSession).toHaveBeenCalledWith(USER_ID);
  });

  it("帳密不正確時只顯示籠統的訊息，而且不登入", async () => {
    vi.mocked(verifyCredentials).mockResolvedValueOnce(null);

    await expect(login(null, buildFormData(VALID_FIELDS))).resolves.toEqual({
      values: { email: "dev@example.com" },
      formError: "Email 或密碼錯誤",
    });
    expect(startSession).not.toHaveBeenCalled();
  });

  it("沒填密碼時不查詢帳號", async () => {
    const state = await login(null, buildFormData({ ...VALID_FIELDS, password: "" }));

    expect(state?.fieldErrors).toEqual({ password: ["請輸入密碼"] });
    expect(verifyCredentials).not.toHaveBeenCalled();
  });

  it.each(rejectedAttemptCases)(
    "次數檢查結果是 $attemptResult 時顯示訊息，而且不檢查密碼",
    async ({ attemptResult, expectedMessage }) => {
      vi.mocked(recordLoginAttempt).mockResolvedValue(attemptResult);

      await expect(login(null, buildFormData(VALID_FIELDS))).resolves.toEqual({
        values: { email: "dev@example.com" },
        formError: expectedMessage,
      });
      expect(verifyCredentials).not.toHaveBeenCalled();
    },
  );

  it("用整理過的 Email 計數，改大小寫或加空白不能繞過", async () => {
    await login(null, buildFormData({ ...VALID_FIELDS, email: " Dev@Example.com " }));

    expect(recordLoginAttempt).toHaveBeenCalledWith("dev@example.com", "203.0.113.10");
  });

  it("只有登入成功才清除次數", async () => {
    vi.mocked(verifyCredentials).mockResolvedValueOnce(null).mockResolvedValueOnce(USER_ID);

    await login(null, buildFormData(VALID_FIELDS));
    expect(clearLoginAttempts).not.toHaveBeenCalled();

    await expect(login(null, buildFormData(VALID_FIELDS))).rejects.toThrow("轉址到 /search");
    expect(clearLoginAttempts).toHaveBeenCalledWith("dev@example.com");
  });
});

describe("confirmEmail", () => {
  it.each([
    { isValid: true, expectedState: "verified" },
    { isValid: false, expectedState: "invalid" },
  ])("驗證結果是 $isValid 時回傳 $expectedState", async ({ isValid, expectedState }) => {
    vi.mocked(verifyEmail).mockResolvedValueOnce(isValid);

    await expect(confirmEmail(null, buildFormData({ token: "some-token" }))).resolves.toBe(expectedState);
    expect(verifyEmail).toHaveBeenCalledWith("some-token");
  });

  it("Redis 或資料庫故障時回傳 unavailable，不讓頁面出錯", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(verifyEmail).mockRejectedValueOnce(new Error("連線失敗"));

    await expect(confirmEmail(null, buildFormData({ token: "some-token" }))).resolves.toBe("unavailable");
  });
});

describe("logout", () => {
  it("結束登入狀態並前往登入頁", async () => {
    await expect(logout()).rejects.toThrow("轉址到 /login");
    expect(endSession).toHaveBeenCalledOnce();
  });
});
