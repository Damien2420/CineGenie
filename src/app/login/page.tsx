import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { LoginForm } from "./login-form";

/**
 * 登入頁：已登入的人直接前往搜尋頁
 * @returns 登入表單與前往註冊頁的連結
 */
export default async function LoginPage() {
  if (await getCurrentUser()) {
    redirect("/search");
  }

  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-6 py-10">
      <h1 className="text-2xl font-bold">登入</h1>
      <LoginForm />
      <p className="mt-6 text-sm">
        還沒有帳號？
        <Link href="/register" className="underline">
          註冊
        </Link>
      </p>
    </main>
  );
}
