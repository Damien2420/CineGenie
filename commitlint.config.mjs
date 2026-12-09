// commitlint 設定：commit 訊息必須符合 Conventional Commits
// 由 .husky/commit-msg 在每次 git commit 時執行
// 規則清單：https://commitlint.js.org/reference/rules.html

/** @type {import("@commitlint/types").UserConfig} */
const commitlintConfig = {
  extends: ["@commitlint/config-conventional"],
};

export default commitlintConfig;
