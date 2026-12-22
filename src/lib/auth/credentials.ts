import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { LoginInput, RegisterInput } from "./credential-schemas";
import { hashPassword, verifyPassword } from "./password";

/** Prisma 錯誤代碼：違反唯一約束 */
const UNIQUE_CONSTRAINT_ERROR_CODE = "P2002";

/** registerUser 的結果：用 status 區分成功與 Email 已被註冊 */
export type RegisterResult = { status: "created"; userId: string } | { status: "email-taken" };

/**
 * 建立帳密登入的使用者
 * 不先查 Email 是否存在，直接新增並處理重複錯誤：
 * 先查再新增的話，兩個請求可能同時查到「不存在」，最後仍要靠資料庫的唯一約束擋下
 * @param input 通過 registerSchema 驗證的註冊資料
 * @returns 註冊結果，見 RegisterResult
 */
export async function registerUser({ name, email, password }: RegisterInput): Promise<RegisterResult> {
  const passwordHash = await hashPassword(password);

  try {
    const user = await prisma.user.create({
      data: { name, email, passwordHash },
      select: { id: true },
    });
    return { status: "created", userId: user.id };
  } catch (error) {
    // 使用者能填的唯一欄位只有 email，所以 P2002 就是 Email 重複
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === UNIQUE_CONSTRAINT_ERROR_CODE) {
      return { status: "email-taken" };
    }
    throw error;
  }
}

/**
 * 檢查 Email 與密碼是否正確
 * 失敗時不區分「帳號不存在」與「密碼錯誤」，避免被用來探測哪些 Email 有註冊
 * @param input 通過 loginSchema 驗證的登入資料
 * @returns 正確時回傳使用者 id，否則回傳 null
 */
export async function verifyCredentials({ email, password }: LoginInput): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true },
  });

  if (!user?.passwordHash) {
    // 結果用不到，只是花掉和驗證密碼差不多的時間；否則「帳號不存在」會明顯比較快，從回應時間就能分辨
    await hashPassword(password);
    return null;
  }

  return (await verifyPassword(password, user.passwordHash)) ? user.id : null;
}
