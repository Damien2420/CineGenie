import { afterEach, describe, expect, it, vi } from "vitest";
import { getPosterUrl, searchMovies } from "./tmdb";

describe("searchMovies", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("把 TMDB 的 snake_case 欄位轉成 camelCase，並丟掉不需要的欄位", async () => {
    vi.stubEnv("TMDB_API_READ_ACCESS_TOKEN", "test-token");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(createTmdbResponse([createRawTmdbMovie()])),
    );

    const movieList = await searchMovies("神隱少女");

    expect(movieList).toEqual([
      {
        tmdbId: 129,
        title: "神隱少女",
        originalTitle: "千と千尋の神隠し",
        posterPath: "/spirited-away.jpg",
        releaseDate: "2001-07-20",
      },
    ]);
  });

  it("沒有海報、日期是空字串時轉成 null", async () => {
    vi.stubEnv("TMDB_API_READ_ACCESS_TOKEN", "test-token");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(createTmdbResponse([createRawTmdbMovie({
        poster_path: null,
        release_date: "",
      })]))
    );

    const movieList = await searchMovies("神隱少女");

    expect(movieList).toEqual([
      {
        tmdbId: 129,
        title: "神隱少女",
        originalTitle: "千と千尋の神隠し",
        posterPath: null,
        releaseDate: null,
      }
    ]);
  });

  it("查詢字串只有空白時回傳空陣列，且不呼叫 fetch", async () => {
    vi.stubEnv("TMDB_API_READ_ACCESS_TOKEN", "test-token");
    const fakeFetch = vi.fn();
    vi.stubGlobal("fetch", fakeFetch);
    const movieList = await searchMovies("   ");

    expect(movieList).toEqual([]);
    expect(fakeFetch).not.toHaveBeenCalled();
  });

  it("沒有 token 時拋出錯誤，且不呼叫 fetch", async () => {
    vi.stubEnv("TMDB_API_READ_ACCESS_TOKEN", "");
    const fakeFetch = vi.fn();
    vi.stubGlobal("fetch", fakeFetch);

    await expect(searchMovies("神隱少女")).rejects.toThrow("TMDB_API_READ_ACCESS_TOKEN");
    expect(fakeFetch).not.toHaveBeenCalled();
  });

  it("TMDB 回 401 時拋出包含狀態碼的錯誤", async () => {
    vi.stubEnv("TMDB_API_READ_ACCESS_TOKEN", "test-token");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 401})));

    await expect(searchMovies("神隱少女")).rejects.toThrow("401");
  });

  it("送出的網址參數與 Authorization header 正確", async () => {
    vi.stubEnv("TMDB_API_READ_ACCESS_TOKEN", "test-token");
    const fakeFetch = vi.fn().mockResolvedValue(createTmdbResponse([createRawTmdbMovie()]));
    vi.stubGlobal("fetch", fakeFetch);

    await searchMovies("Tom & Jerry");

    const [ url, options ] = fakeFetch.mock.calls[0];
    expect(options.headers).toEqual({
      Authorization: "Bearer test-token",
      accept: "application/json",
    });
    expect(url.searchParams.get("query")).toBe("Tom & Jerry");
    expect(url.searchParams.get("language")).toBe("zh-TW");
    expect(url.searchParams.get("include_adult")).toBe("false");
  });
});

describe("getPosterUrl", () => {
  it("有海報路徑時組成 TMDB 圖片 CDN 的完整網址", () => {
    expect(getPosterUrl("/qIVSUzgVfg1citQeZdBDGKTinUb.jpg")).toBe("https://image.tmdb.org/t/p/w185/qIVSUzgVfg1citQeZdBDGKTinUb.jpg");
  });

  it("海報路徑是 null 時回傳 null", () => {
    expect(getPosterUrl(null)).toBeNull();
  });
});

/**
 * 產生一筆 TMDB 原始格式（snake_case）的電影資料，預設為合法的《神隱少女》
 * @param overrides 要覆寫的欄位，例如 `{ poster_path: null }`
 * @returns 可放進 TMDB 回應 `results` 陣列的電影物件
 */
function createRawTmdbMovie(overrides: Record<string, unknown> = {}) {
  return {
    id: 129,
    title: "神隱少女",
    original_title: "千と千尋の神隠し",
    poster_path: "/spirited-away.jpg",
    release_date: "2001-07-20",
    // 以下是 TMDB 會回傳、但 searchMovies 會丟掉的欄位
    overview: "劇情簡介",
    vote_average: 8.5,
    ...overrides,
  };
}

/**
 * 把電影陣列包成 TMDB `/search/movie` 的成功回應
 * @param results TMDB 原始格式的電影陣列
 * @returns 狀態碼 200 的假 Response
 */
function createTmdbResponse(results: unknown[]): Response {
  const responseBody = {
    page: 1,
    results,
    total_pages: 1,
    total_results: results.length,
  };
  return new Response(JSON.stringify(responseBody), { status: 200 });
}
