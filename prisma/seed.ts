// 一定要放第一行：seed 用 tsx 在 Next.js 外部執行，沒有人幫忙讀 .env，
// 且必須在載入 prisma client（會讀 DATABASE_URL）之前完成
import "dotenv/config";
import { prisma } from "../src/lib/prisma";

/** 開發用測試使用者，接上登入之前所有功能都以這位使用者開發 */
const DEV_USER = {
  name: "開發測試使用者",
  email: "dev@cinegenie.test",
};

/**
 * 寫入開發用測試資料
 * 以 email 做 upsert：已存在就更新名稱、不存在就新增，重複執行結果相同，也不會刪掉其他資料
 */
async function main(): Promise<void> {
  const devUser = await prisma.user.upsert({
    where: { email: DEV_USER.email },
    update: { name: DEV_USER.name },
    create: DEV_USER,
  });
  console.log(`測試使用者已就緒：${devUser.email}（id: ${devUser.id}）`);
}

main()
  .catch((error) => {
    console.error(error);
    // 用 exitCode 而不是 process.exit(1)，讓 finally 的斷線有機會執行
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
