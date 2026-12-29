import * as z from "zod";

const TMDB_API_BASE_URL = "https://api.themoviedb.org/3";

/** TMDB 圖片 CDN 的根網址，後面接尺寸與海報路徑 */
const TMDB_POSTER_IMAGE_URL_PREFIX = "https://image.tmdb.org/t/p/";

/** 海報尺寸：w185 寬 185px，適合搜尋結果列表的縮圖 */
const TMDB_POSTER_IMAGE_SIZE = "w185";

/** 呼叫 TMDB 的逾時時間（毫秒），超過就中止請求，避免頁面一直卡住 */
const TMDB_REQUEST_TIMEOUT_MS = 10_000;

/**
 * TMDB 搜尋結果中的單筆電影：驗證 TMDB 原始格式（snake_case），
 * 再轉成與 Prisma `Movie` 模型同名的 camelCase 欄位；
 * releaseDate 仍是 YYYY-MM-DD 字串，寫入資料庫前要先轉成 Date
 */
const tmdbMovieSchema = z
  .object({
    id: z.number(),
    title: z.string().trim(),
    original_title: z.string().trim(),
    poster_path: z.string().nullable(),
    // TMDB 遇到上映日期未知時常回傳空字串，也可能是 null
    release_date: z.string().nullable(),
  })
  .transform((movie) => ({
    tmdbId: movie.id,
    title: movie.title,
    originalTitle: movie.original_title,
    posterPath: movie.poster_path || null,
    releaseDate: movie.release_date || null,
  }));

/** TMDB `/search/movie` 的回應：只取第一頁的 `results` */
const searchMovieResponseSchema = z.object({
  results: z.array(tmdbMovieSchema),
});

/** 轉換後的單筆電影資料 */
export type TmdbMovie = z.infer<typeof tmdbMovieSchema>;

/**
 * 以片名向 TMDB 搜尋電影（只取第一頁、繁體中文、排除成人內容）
 * @param query 使用者輸入的片名，前後空白會被去除
 * @returns 符合的電影清單；查詢字串為空時直接回傳空陣列，不呼叫 API
 * @throws 未設定環境變數 TMDB_API_READ_ACCESS_TOKEN 時拋出 Error
 * @throws TMDB 回應非 2xx 狀態碼時拋出 Error，訊息包含狀態碼
 * @throws 請求超過逾時時間時拋出 TimeoutError（DOMException）
 * @throws 回應格式不符預期時拋出 ZodError
 */
export async function searchMovies(query: string): Promise<TmdbMovie[]> {
  const trimmedQuery = query.trim();
  if (trimmedQuery === "") {
    return [];
  }

  const apiToken = process.env.TMDB_API_READ_ACCESS_TOKEN;
  if (!apiToken) {
    throw new Error(
      "缺少環境變數 TMDB_API_READ_ACCESS_TOKEN，請參考 .env.example 設定 .env",
    );
  }

  // 用 URL 物件組查詢參數，中文與 & 等保留字元會自動編碼
  const url = new URL(`${TMDB_API_BASE_URL}/search/movie`);
  url.searchParams.set("query", trimmedQuery);
  url.searchParams.set("language", "zh-TW");
  url.searchParams.set("include_adult", "false");

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${apiToken}`,
      accept: "application/json",
    },
    signal: AbortSignal.timeout(TMDB_REQUEST_TIMEOUT_MS),
  });

  // fetch 遇到 4xx、5xx 不會 throw，必須自己檢查
  if (!response.ok) {
    throw new Error(
      `TMDB 搜尋失敗，狀態碼：${response.status} ${response.statusText}`,
    );
  }

  const responseBody = searchMovieResponseSchema.parse(await response.json());
  return responseBody.results;
}

/**
 * 把 TMDB 的海報路徑組成可直接顯示的圖片網址
 * @param posterPath TMDB 回傳的海報路徑（例如 `/abc.jpg`），電影沒有海報時為 null
 * @returns 圖片 CDN 的完整網址；沒有海報時回傳 null，由呼叫端顯示佔位圖
 */
export function getPosterUrl(posterPath: string | null): string | null {
  if (posterPath === null) {
    return null;
  }
  return `${TMDB_POSTER_IMAGE_URL_PREFIX}${TMDB_POSTER_IMAGE_SIZE}${posterPath}`;
}