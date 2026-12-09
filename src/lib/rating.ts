/**
 * 把資料庫存的評分（0～10 的整數）轉成畫面顯示的星數（0～5，半星制）
 *
 * 寫入資料庫前已由 Zod 驗證過範圍，這裡收到不合法的值代表程式有 bug，因此直接拋出錯誤
 *
 * @param rating 資料庫中的評分，必須是 0～10 的整數
 * @returns 星數，範圍 0～5，以 0.5 為單位
 * @throws {RangeError} rating 超出 0～10 或不是整數（含 NaN）時
 */
export function ratingToStars(rating: number): number {
  if (rating < 0 || rating > 10) {
    throw new RangeError(`評分超出範圍，必須介於 0～10，收到：${rating}`);
  }
  if (!Number.isInteger(rating)) {
    throw new RangeError(`評分必須是整數，收到：${rating}`);
  }

  return rating / 2;
}
