/** Split the outlet's existing bonus; never multiply the outlet's earnings. */
export function openingBonusShares(total: number | null, isOpening: boolean) {
  if (total === null) return { first: null, second: null };
  if (!Number.isSafeInteger(total) || total < 0) throw Error("Bonus omset tidak valid.");
  const second = isOpening ? Math.floor(total / 2) : 0;
  return { first: total - second, second };
}
