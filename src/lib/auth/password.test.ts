import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("hashPassword 與 verifyPassword", () => {
  it("正確的密碼驗證通過", async () => {
    const storedHash = await hashPassword("correct horse battery staple");

    await expect(verifyPassword("correct horse battery staple", storedHash)).resolves.toBe(true);
  });

  it("錯誤的密碼驗證失敗", async () => {
    const storedHash = await hashPassword("correct horse battery staple");

    await expect(verifyPassword("wrong password", storedHash)).resolves.toBe(false);
  });

  it("相同密碼每次產生的雜湊都不同（鹽值是隨機的）", async () => {
    const firstHash = await hashPassword("same password");
    const secondHash = await hashPassword("same password");

    expect(firstHash).not.toBe(secondHash);
  });

  it("雜湊字串帶有演算法與參數，且不含明文密碼", async () => {
    const storedHash = await hashPassword("my secret");

    expect(storedHash.startsWith("scrypt$131072$8$1$")).toBe(true);
    expect(storedHash).not.toContain("my secret");
  });

  it("雜湊格式不正確時拋出錯誤", async () => {
    await expect(verifyPassword("any", "not-a-valid-hash")).rejects.toThrow("密碼雜湊格式不正確");
  });
});
