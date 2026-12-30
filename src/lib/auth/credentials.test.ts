import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { registerUser, verifyCredentials } from "./credentials";
import { hashPassword, verifyPassword } from "./password";

// 不連資料庫，也不真的執行 scrypt（很慢）；只測這個檔案自己的判斷
const { createMock, findUniqueMock } = vi.hoisted(() => ({ createMock: vi.fn(), findUniqueMock: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ prisma: { user: { create: createMock, findUnique: findUniqueMock } } }));
vi.mock("./password", () => ({ hashPassword: vi.fn(), verifyPassword: vi.fn() }));

const USER_ID = "0193a5e2-7c4b-7d8e-9f01-23456789abcd";
const REGISTER_INPUT = { name: "Dev", email: "dev@example.com", password: "password123" };
const LOGIN_INPUT = { email: "dev@example.com", password: "password123" };

beforeEach(() => {
  vi.resetAllMocks();
});

describe("registerUser", () => {
  beforeEach(() => {
    vi.mocked(hashPassword).mockResolvedValue("hashed");
  });

  it("只把雜湊存進資料庫，不存明文密碼", async () => {
    createMock.mockResolvedValueOnce({ id: USER_ID });

    await expect(registerUser(REGISTER_INPUT)).resolves.toEqual({ status: "created", userId: USER_ID });
    expect(createMock).toHaveBeenCalledWith({
      data: { name: "Dev", email: "dev@example.com", passwordHash: "hashed" },
      select: { id: true },
    });
  });

  it("Email 重複時回傳 email-taken", async () => {
    createMock.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("重複", { code: "P2002", clientVersion: "test" }),
    );

    await expect(registerUser(REGISTER_INPUT)).resolves.toEqual({ status: "email-taken" });
  });

  it("其他資料庫錯誤往上拋", async () => {
    const connectionError = new Error("連不上資料庫");
    createMock.mockRejectedValueOnce(connectionError);

    await expect(registerUser(REGISTER_INPUT)).rejects.toBe(connectionError);
  });
});

describe("verifyCredentials", () => {
  it("密碼正確時回傳使用者 id", async () => {
    findUniqueMock.mockResolvedValueOnce({ id: USER_ID, passwordHash: "hashed" });
    vi.mocked(verifyPassword).mockResolvedValueOnce(true);

    await expect(verifyCredentials(LOGIN_INPUT)).resolves.toBe(USER_ID);
    expect(verifyPassword).toHaveBeenCalledWith("password123", "hashed");
  });

  it("密碼錯誤時回傳 null", async () => {
    findUniqueMock.mockResolvedValueOnce({ id: USER_ID, passwordHash: "hashed" });
    vi.mocked(verifyPassword).mockResolvedValueOnce(false);

    await expect(verifyCredentials(LOGIN_INPUT)).resolves.toBeNull();
  });

  it.each([
    { reason: "帳號不存在", user: null },
    { reason: "帳號沒有密碼（只用 Google 登入）", user: { id: USER_ID, passwordHash: null } },
  ])("$reason 時回傳 null，而且仍執行一次雜湊", async ({ user }) => {
    findUniqueMock.mockResolvedValueOnce(user);

    await expect(verifyCredentials(LOGIN_INPUT)).resolves.toBeNull();
    expect(hashPassword).toHaveBeenCalledOnce();
    expect(verifyPassword).not.toHaveBeenCalled();
  });
});
