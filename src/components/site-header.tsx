import Link from "next/link";
import { logout } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/auth/current-user";

/**
 * 全站導覽列：依登入狀態顯示使用者名稱與登出，或登入與註冊連結
 * @returns 導覽列
 */
export async function SiteHeader() {
  const user = await getCurrentUser();

  return (
    <header className="border-b border-gray-200">
      <nav className="mx-auto flex w-full max-w-3xl items-center gap-4 px-6 py-3">
        <Link href="/search" className="mr-auto font-bold">
          CineGenie
        </Link>
        {user ? (
          <>
            <span className="truncate">{user.name}</span>
            {/* 用表單而不是連結：登出會改變狀態，必須是 POST，否則連結被預先載入時可能誤觸登出 */}
            <form action={logout}>
              <button type="submit" className="shrink-0 underline">
                登出
              </button>
            </form>
          </>
        ) : (
          <>
            <Link href="/login">登入</Link>
            <Link href="/register">註冊</Link>
          </>
        )}
      </nav>
    </header>
  );
}
