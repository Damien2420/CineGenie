import { beforeEach, describe, expect, it, vi } from "vitest";
import { login, logout, register } from "./actions";
import { registerUser, verifyCredentials } from "./credentials";
import { endSession, startSession } from "./session";

vi.mock("./credentials", () => ({ registerUser: vi.fn(), verifyCredentials: vi.fn() }));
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
});

describe("register", () => {
  const VALID_FIELDS = { name: "小明", email: "dev@example.com", password: "password123" };

  it("成功時登入並前往搜尋頁", async () => {
    vi.mocked(registerUser).mockResolvedValueOnce({ status: "created", userId: USER_ID });

    await expect(register(null, buildFormData(VALID_FIELDS))).rejects.toThrow("轉址到 /search");
    expect(registerUser).toHaveBeenCalledWith(VALID_FIELDS);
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
    expect(startSession).not.toHaveBeenCalled();
  });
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
});

describe("logout", () => {
  it("結束登入狀態並前往登入頁", async () => {
    await expect(logout()).rejects.toThrow("轉址到 /login");
    expect(endSession).toHaveBeenCalledOnce();
  });
});
