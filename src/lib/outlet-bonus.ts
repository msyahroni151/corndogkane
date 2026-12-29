/** Sales bonus is calculated per outlet/day, before any period aggregation. */
export const outletBonusIncreaseStart = "2026-12-16";
export function outletBonus(gross: number, dailyRate: number | null, date = outletBonusIncreaseStart) {
  if (gross >= 2000000) {
    if (dailyRate == null) return null;
    // Rp200,000 includes the outlet's daily wage; add Rp10,000 per full
    // Rp100,000 of turnover above Rp2 million. Return only the bonus portion.
    const extra = date >= outletBonusIncreaseStart ? Math.floor((gross - 2000000) / 100000) * 10000 : 0;
    const totalPay = 200000 + extra;
    return Math.max(0, totalPay - dailyRate);
  }
  return gross < 600000 ? 0 : (Math.floor((gross - 600000) / 100000) + 1) * 5000;
}
export function outletBonusRate(name: string, date: string, rate: number | null, gross: number) {
  // Keep the existing CIJERAH payroll rate exception consistent with the inclusive 200k rule.
  return name.trim().toUpperCase() === "CIJERAH" && date >= "2026-10-01"
    ? gross >= 800000
      ? 100000
      : 95000
    : rate;
}
