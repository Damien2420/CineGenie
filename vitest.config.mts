import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // 讓測試也能解析 tsconfig.json 的 @/* 路徑別名（Vite 8 內建，不需要額外外掛）
    tsconfigPaths: true,
  },
  test: {
    // 目前只測伺服器端程式碼，不需要瀏覽器 DOM；之後測 React 元件再改用 jsdom
    environment: "node",
    // 測試檔與被測檔放在一起，例如 src/lib/rating.ts 與 src/lib/rating.test.ts
    include: ["src/**/*.test.ts"],
    // 整合測試要連真的 Redis，不在 npm test（pre-commit 也會跑）執行，改用 npm run test:integration
    exclude: [...configDefaults.exclude, "src/**/*.integration.test.ts"],
  },
});
