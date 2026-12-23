import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { RegisterForm } from "./register-form";

/**
 * 註冊頁：已登入的人不需要註冊，直接前往搜尋頁
 * @returns 註冊表單與前往登入頁的連結
 */
export default async function RegisterPage() {
  if (await getCurrentUser()) {
    redirect("/search");
  }

  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-6 py-10">
      <h1 className="text-2xl font-bold">註冊</h1>
      <RegisterForm />
      <p className="mt-6 text-sm">
        已經有帳號？
        <Link href="/login" className="underline">
          登入
        </Link>
      </p>
    </main>
  );
}
