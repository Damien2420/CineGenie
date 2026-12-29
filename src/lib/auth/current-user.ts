import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "./session";

/**
 * 取得目前登入的使用者資料
 * 只查頁面需要的欄位，不查整筆資料：之後 User 會加上 passwordHash，不能讓它被帶到頁面上
 * 用 React 的 cache 包起來：同一次頁面渲染中多個元件呼叫，只會查一次資料庫
 * @returns 已登入時回傳使用者資料；未登入、token 無效，或使用者已被刪除時回傳 null
 */
export const getCurrentUser = cache(async () => {
  const userId = await getCurrentUserId();
  if (!userId) {
    return null;
  }

  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, emailVerified: true, image: true },
  });
});
