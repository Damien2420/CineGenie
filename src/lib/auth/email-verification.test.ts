import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendMail } from "@/lib/mailer";
import { sendVerificationEmail, verifyEmail } from "./email-verification";
import { consumeVerificationToken, issueVerificationToken } from "./email-verification-store";

const { updateMock } = vi.hoisted(() => ({ updateMock: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { update: updateMock } } }));
vi.mock("@/lib/mailer", () => ({ sendMail: vi.fn() }));
vi.mock("./email-verification-store", () => ({ consumeVerificationToken: vi.fn(), issueVerificationToken: vi.fn() }));

const USER_ID = "0193a5e2-7c4b-7d8e-9f01-23456789abcd";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("sendVerificationEmail", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("把帶有 token 的連結寄給使用者", async () => {
    vi.stubEnv("APP_URL", "https://cinegenie.example.com");
    vi.mocked(issueVerificationToken).mockResolvedValueOnce("new-token");

    await sendVerificationEmail(USER_ID, "dev@example.com");

    expect(issueVerificationToken).toHaveBeenCalledWith(USER_ID);
    expect(sendMail).toHaveBeenCalledWith({
      to: "dev@example.com",
      subject: "確認你的 CineGenie 信箱",
      text: expect.stringContaining("https://cinegenie.example.com/verify-email?token=new-token"),
    });
  });

  it("沒有設定 APP_URL 時拋出錯誤，不寄信", async () => {
    vi.stubEnv("APP_URL", "");

    await expect(sendVerificationEmail(USER_ID, "dev@example.com")).rejects.toThrow("缺少環境變數 APP_URL");
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe("verifyEmail", () => {
  it("token 有效時，把該使用者改成已驗證", async () => {
    vi.mocked(consumeVerificationToken).mockResolvedValueOnce(USER_ID);

    await expect(verifyEmail("valid-token")).resolves.toBe(true);
    expect(updateMock).toHaveBeenCalledWith({ where: { id: USER_ID }, data: { emailVerified: true } });
  });

  it("token 無效時回傳 false，而且不改資料庫", async () => {
    vi.mocked(consumeVerificationToken).mockResolvedValueOnce(null);

    await expect(verifyEmail("invalid-token")).resolves.toBe(false);
    expect(updateMock).not.toHaveBeenCalled();
  });
});
