import { describe, expect, it } from "vitest";
import { ratingToStars } from "./rating";

describe("ratingToStars", () => {
  it("下限 0 分轉成 0 顆星", () => {
    expect(ratingToStars(0)).toBe(0);
  });

  it("上限 10 分轉成 5 顆星", () => {
    expect(ratingToStars(10)).toBe(5);
  });

  it("奇數 1 分轉成半顆星", () => {
    expect(ratingToStars(1)).toBe(0.5);
  });

  it("中間的奇數 7 分轉成 3.5 顆星", () => {
    expect(ratingToStars(7)).toBe(3.5);
  });

  it("低於下限的 -1 拋出 RangeError", () => {
    expect(() => ratingToStars(-1)).toThrow(RangeError);
  });

  it("高於上限的 11 拋出 RangeError", () => {
    expect(() => ratingToStars(11)).toThrow(RangeError);
  });

  it("非整數的 3.5 拋出 RangeError，訊息帶出收到的值", () => {
    expect(() => ratingToStars(3.5)).toThrow("評分必須是整數，收到：3.5");
  });

  it("NaN 拋出 RangeError", () => {
    expect(() => ratingToStars(Number.NaN)).toThrow(RangeError);
  });
});
