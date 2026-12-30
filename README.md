# CineGenie

個人電影紀錄網站：搜尋電影、記錄看過的電影與評分、管理「想看」清單、建立自己的片單。

## 技術棧

Next.js 16（App Router）、TypeScript、Tailwind CSS 4、Prisma 7、PostgreSQL 18 與 Redis 8（本機 Docker）、Zod、Nodemailer（本機用 Mailpit 收信）、Vitest。

## 需要先安裝

| 工具 | 版本 |
|------|------|
| Node.js | 24 以上 |
| Docker Desktop | 含 Docker Compose v2 |
| Git | 任意近期版本 |

## 從零啟動

以下指令都在專案根目錄執行。

### 1. 安裝套件

```bash
npm install
```

### 2. 建立環境變數檔

```bash
cp .env.example .env
```

Windows PowerShell 使用 `Copy-Item .env.example .env`。

| 變數 | 要做什麼 |
|------|----------|
| `DATABASE_URL`、`REDIS_URL`、`SMTP_URL`、`MAIL_FROM` | 範本裡的值已對應 `docker-compose.yml`，不用修改 |
| `JWT_SECRET` | 登入用的密鑰，用下面的指令產生後填入 |
| `TMDB_API_READ_ACCESS_TOKEN` | 搜尋電影用，到 TMDB 帳號設定頁取得 API Read Access Token 後填入 |

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

其他變數是後續功能使用，先保持註解。

### 3. 啟動資料庫、Redis 與 Mailpit

先開啟 Docker Desktop，再執行：

```bash
npm run db:up
docker compose ps
```

三個服務的 `STATUS` 欄都顯示 `(healthy)` 才代表可以接受連線。

Mailpit 是開發用的假信箱：網站寄出的信都會被它收下，不會真的寄給收件人。開啟 <http://localhost:8025> 查看。

### 4. 建立資料表並產生 Prisma Client

```bash
npx prisma migrate deploy
npx prisma generate
```

- `migrate deploy` 只套用 `prisma/migrations/` 裡現有的 migration，不會產生新的 migration。
- Prisma 7 的 migrate 不會自動 generate，要另外執行 `generate`；Prisma Client 會產生在 `src/generated/prisma`（不進版控）。

### 5. 寫入開發用測試資料

```bash
npm run db:seed
```

會建立一位測試使用者 `dev@cinegenie.test`，可重複執行。這個帳號沒有密碼，不能用來登入；要登入請到 `/register` 註冊。

### 6. 啟動開發伺服器

```bash
npm run dev
```

開啟 <http://localhost:3000>。使用 VS Code 時，也可以在「執行與偵錯」面板（`Ctrl+Shift+D`）選擇 `Next.js: debug server-side` 後按 `F5`。

## 常用指令

| 指令 | 用途 |
|------|------|
| `npm run dev` | 啟動開發伺服器 |
| `npm run build` | 建置正式版，同時做型別檢查 |
| `npm run lint` | ESLint 檢查 |
| `npm test` | 執行一次所有單元測試 |
| `npm run test:watch` | 監看模式，存檔自動重跑測試 |
| `npm run test:integration` | 執行整合測試，要先啟動 Redis 與 Mailpit；會清空 Redis 的第 15 號資料庫 |
| `npm run db:up` | 啟動 PostgreSQL、Redis 與 Mailpit 容器 |
| `npm run db:migrate -- --name <名稱>` | 修改 `schema.prisma` 後產生並套用 migration，接著 generate |
| `npm run db:seed` | 寫入測試資料 |
| `npm run db:studio` | 用瀏覽器查看、編輯資料庫 |

## Commit 規範

commit 訊息必須符合 [Conventional Commits](https://www.conventionalcommits.org/)，例如 `feat: add movie search page`、`fix: handle missing poster path`。

`npm install` 時會透過 `prepare` script 自動啟用 husky 的 Git hooks：

| hook | 執行內容 |
|------|----------|
| `pre-commit` | `npm test`，測試失敗就不會 commit |
| `commit-msg` | commitlint 檢查訊息格式（規則見 `commitlint.config.mjs`），不符合就不會 commit |

不 commit 也能先檢查訊息：`echo "feat: add search" | npx commitlint`
