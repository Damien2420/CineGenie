import { beforeEach, describe, expect, it, vi } from "vitest";
import { getClientIp } from "./client-ip";

const { requestHeaders } = vi.hoisted(() => ({ requestHeaders: new Headers() }));

vi.mock("next/headers", () => ({ headers: async () => requestHeaders }));

describe("getClientIp", () => {
  beforeEach(() => {
    requestHeaders.delete("x-forwarded-for");
  });

  it.each([
    { name: "只有一個 IP", forwardedFor: "203.0.113.10", expected: "203.0.113.10" },
    { name: "IPv6", forwardedFor: "2001:db8::1", expected: "2001:db8::1" },
    {
      name: "使用者自己填了假 IP，代理把真正的 IP 加在最後面",
      forwardedFor: "1.1.1.1, 203.0.113.10",
      expected: "203.0.113.10",
    },
    { name: "不是 IP 的內容", forwardedFor: "not-an-ip", expected: "unknown" },
    { name: "空白", forwardedFor: "", expected: "unknown" },
  ])("$name：回傳 $expected", async ({ forwardedFor, expected }) => {
    requestHeaders.set("x-forwarded-for", forwardedFor);

    await expect(getClientIp()).resolves.toBe(expected);
  });

  it("沒有標頭時回傳 unknown", async () => {
    await expect(getClientIp()).resolves.toBe("unknown");
  });
});
