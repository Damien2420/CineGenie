import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

// 開發模式存檔時 Next.js 會重新執行模組，模組層的變數會重建；
// globalThis 屬於整個 Node 行程，把 client 存在這裡才能在熱重載後重複使用，避免連線池越開越多
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * 建立 Prisma Client，透過 PostgreSQL 的 driver adapter 連線
 * @returns 新的 PrismaClient 實例
 * @throws 未設定 DATABASE_URL 時拋出錯誤，避免帶著 undefined 連線字串啟動
 */
function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("缺少環境變數 DATABASE_URL，請參考 .env.example 建立 .env");
  }
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

/** 整個專案共用的 Prisma Client，只能在伺服器端使用 */
export const prisma = globalForPrisma.prisma ?? createPrismaClient();

// 正式環境不會熱重載，模組只執行一次，不需要存到 globalThis
if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
