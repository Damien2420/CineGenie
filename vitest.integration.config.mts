import { defineConfig } from "vitest/config";

// 整合測試設定：連真的 Redis，執行前要先啟動 docker compose 的 redis（CI 由 service container 提供）
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    include: ["src/**/*.integration.test.ts"],
    env: {
      // 用第 15 號資料庫，測試會清空它，才不會動到開發用的第 0 號資料庫
      REDIS_URL: "redis://localhost:6379/15",
    },
    // 所有測試檔共用同一個 Redis 資料庫，平行執行會互相清掉資料，所以一次只跑一個檔案
    fileParallelism: false,
  },
});
