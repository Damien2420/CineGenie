import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "./current-user";
import { getCurrentUserId } from "./session";

// 不連資料庫：把 prisma.user.findUnique 換成假的，只測「有沒有登入、查哪些欄位」
const { findUniqueMock } = vi.hoisted(() => ({ findUniqueMock: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: findUniqueMock } } }));
vi.mock("./session", () => ({ getCurrentUserId: vi.fn() }));

const USER_ID = "0193a5e2-7c4b-7d8e-9f01-23456789abcd";

describe("getCurrentUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("未登入時回傳 null，而且不查資料庫", async () => {
    vi.mocked(getCurrentUserId).mockResolvedValueOnce(null);

    await expect(getCurrentUser()).resolves.toBeNull();
    expect(findUniqueMock).not.toHaveBeenCalled();
  });

  it("已登入時只查頁面需要的欄位", async () => {
    const user = { id: USER_ID, name: "Dev", email: "dev@example.com", emailVerified: false, image: null };
    vi.mocked(getCurrentUserId).mockResolvedValueOnce(USER_ID);
    findUniqueMock.mockResolvedValueOnce(user);

    await expect(getCurrentUser()).resolves.toEqual(user);
    expect(findUniqueMock).toHaveBeenCalledWith({
      where: { id: USER_ID },
      select: { id: true, name: true, email: true, emailVerified: true, image: true },
    });
  });

  it("token 有效但使用者已被刪除時回傳 null", async () => {
    vi.mocked(getCurrentUserId).mockResolvedValueOnce(USER_ID);
    findUniqueMock.mockResolvedValueOnce(null);

    await expect(getCurrentUser()).resolves.toBeNull();
  });
});
