"use client"; // Error boundary 必須是 Client Component

import { useEffect } from "react";

/**
 * 搜尋頁的錯誤畫面：TMDB 回應錯誤、逾時或回應格式不符時，取代 /search 的頁面內容
 * @param props.error 頁面拋出的錯誤。來自 Server Component 的錯誤在 production 只帶通用訊息與 digest，不直接顯示給使用者
 * @param props.retry 重新向伺服器取得並重新渲染這個區段，適合 TMDB 暫時性失敗後再試一次
 * @returns 錯誤說明、重試按鈕與回到搜尋頁的連結
 */
export default function SearchError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    // 先記在瀏覽器 console；之後接錯誤追蹤服務時改送到那裡
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <h1 className="text-2xl font-bold">搜尋電影</h1>

      <div role="alert" className="mt-8 rounded border border-red-200 bg-red-50 p-4">
        <h2 className="font-semibold text-red-800">搜尋時發生問題</h2>
        <p className="mt-1 text-sm text-red-700">
          電影資料庫暫時沒有回應，請稍後再試一次。
        </p>
      </div>

      <div className="mt-6 flex gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="rounded bg-gray-900 px-4 py-2 text-white hover:bg-gray-700"
        >
          重試
        </button>
        {/*
          刻意用 <a> 整頁重新載入，不用 next/link：
          error boundary 只在「路徑」改變時清掉錯誤狀態，/search?query=... 到 /search 路徑相同，
          用 Link 做 client-side 導航會一直停在這個錯誤畫面
        */}
        <a
          href="/search"
          className="rounded border border-gray-300 px-4 py-2 hover:bg-gray-100"
        >
          回到搜尋
        </a>
      </div>
    </main>
  );
}
