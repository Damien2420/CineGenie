import Form from "next/form";
import Image from "next/image";
import { getPosterUrl, searchMovies, type TmdbMovie } from "@/lib/tmdb";

/** TMDB w185 海報的原始寬度（px），給 next/image 推算長寬比、避免版面跳動 */
const POSTER_INTRINSIC_WIDTH = 185;

/** TMDB w185 海報的原始高度（px），海報比例固定為 2:3 */
const POSTER_INTRINSIC_HEIGHT = 278;

/**
 * 電影搜尋頁：以網址的 `query` 參數向 TMDB 搜尋並列出結果
 * @param props Next 傳入的頁面參數，`searchParams` 是 Promise，需 await 後才能讀取
 * @returns 搜尋表單、依狀態切換的搜尋結果區塊，以及 TMDB 來源標示
 */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const { query } = await searchParams;
  const queryString = typeof query === "string" ? query.trim() : "";

  const movies = await searchMovies(queryString);
  const hasSearched = queryString !== "";
  const anyMoviesFound = movies.length > 0;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <h1 className="text-2xl font-bold">搜尋電影</h1>

      <Form action="/search" className="mt-6 flex gap-2">
        <label htmlFor="search-query" className="sr-only">
          片名
        </label>
        <input
          id="search-query"
          name="query"
          type="search"
          defaultValue={queryString}
          placeholder="輸入片名"
          className="flex-1 rounded border border-gray-300 px-3 py-2"
        />
        <button
          type="submit"
          className="rounded bg-gray-900 px-4 py-2 text-white hover:bg-gray-700"
        >
          搜尋
        </button>
      </Form>

      <section className="mt-8">
        {
          !hasSearched ? <SearchHint/> :
          anyMoviesFound ? <MovieList movies={movies}/> :
          <NoResults query={queryString}/>
        }
      </section>

      <footer className="mt-12 border-t border-gray-200 pt-4 text-xs text-gray-500">
        This website uses the TMDB API but is not endorsed or certified by TMDB.
      </footer>
    </main>
  );
}

/**
 * 還沒輸入查詢字時的提示
 * @returns 提示使用者輸入片名的文字
 */
function SearchHint() {
  return <p className="text-gray-500">輸入片名開始搜尋。</p>;
}

/**
 * 有查詢字但 TMDB 沒有任何符合結果時的提示
 * @param props.query 使用者輸入的查詢字，會顯示在訊息中
 * @returns 找不到結果的說明文字
 */
function NoResults({ query }: { query: string }) {
  return <p className="text-gray-500">找不到符合「{query}」的電影。</p>;
}

/**
 * 搜尋結果清單
 * @param props.movies searchMovies 回傳的電影陣列
 * @returns 每部電影一列的清單
 */
function MovieList({ movies }: { movies: TmdbMovie[] }) {
  return (
    <ul className="flex flex-col gap-4">
      {movies.map((movie) => (
        <MovieListItem movie={movie} key={movie.tmdbId}/>
      ))}
    </ul>
  );
}

/**
 * 清單中的單部電影：海報（沒有時顯示佔位）、片名、原文片名、上映年份
 * @param props.movie 要顯示的電影
 * @returns 一個清單項目
 */
function MovieListItem({ movie }: { movie: TmdbMovie }) {
  const posterUrl = getPosterUrl(movie.posterPath);
  const releaseYear = getReleaseYear(movie.releaseDate);

  const shouldShowOriginalTitle = movie.title !== movie.originalTitle;

  return (
    <li className="flex gap-4">
      {posterUrl ? (
        <Image
          src={posterUrl}
          alt={`${movie.title} 的海報`}
          width={POSTER_INTRINSIC_WIDTH}
          height={POSTER_INTRINSIC_HEIGHT}
          className="h-auto w-24 shrink-0 rounded"
        />
      ) : (
        // 沒有海報時用同樣 2:3 比例的灰框佔位，讓每列高度一致
        <div className="flex aspect-[2/3] w-24 shrink-0 items-center justify-center rounded bg-gray-200 text-xs text-gray-500">
          無海報
        </div>
      )}

      <div>
        <h2 className="text-lg font-semibold">{movie.title}</h2>
        {shouldShowOriginalTitle && (
          <p className="text-sm text-gray-500">{movie.originalTitle}</p>
        )}
        {releaseYear && <p className="text-sm text-gray-500">{releaseYear}</p>}
      </div>
    </li>
  );
}

/**
 * 從上映日期取出年份
 * @param releaseDate TMDB 的上映日期，格式為 `YYYY-MM-DD`；日期未知時為 null
 * @returns 四位數年份字串（例如 `"2001"`）；日期未知時回傳 null
 */
function getReleaseYear(releaseDate: string | null): string | null {
  return releaseDate === null ? null : releaseDate.slice(0, 4);
}
