import { createServer, type AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sendMail } from "./mailer";

const testMail = { to: "user@example.com", subject: "測試信", text: "內容" };

describe("sendMail", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each(["SMTP_URL", "MAIL_FROM"])("沒有設定 %s 時拋出錯誤", async (variableName) => {
    vi.stubEnv("SMTP_URL", "smtp://localhost:1025");
    vi.stubEnv("MAIL_FROM", "CineGenie <no-reply@example.com>");
    vi.stubEnv(variableName, "");

    await expect(sendMail(testMail)).rejects.toThrow("缺少環境變數 SMTP_URL 或 MAIL_FROM");
  });

  it("寄信伺服器一直沒有回應時，10 秒後放棄", async () => {
    // 這個伺服器接受連線，但不會回任何訊息
    const silentServer = createServer();
    await new Promise<void>((resolve) => silentServer.listen(0, "127.0.0.1", resolve));
    const { port } = silentServer.address() as AddressInfo;
    vi.stubEnv("SMTP_URL", `smtp://127.0.0.1:${port}`);
    vi.stubEnv("MAIL_FROM", "CineGenie <no-reply@example.com>");

    // 測試不真的等 10 秒：確認程式要求的秒數，但實際給一個 50 毫秒就到期的 signal
    const shortSignal = AbortSignal.timeout(50);
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(shortSignal);

    try {
      await expect(sendMail(testMail)).rejects.toMatchObject({ code: "EABORT" });
      expect(timeoutSpy).toHaveBeenCalledWith(10_000);
    } finally {
      silentServer.close();
    }
  });
});
