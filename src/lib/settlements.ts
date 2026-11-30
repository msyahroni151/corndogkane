export const SETTLEMENT_PENDING_START = new Date("2026-11-16T00:00:00.000Z");

export type SettlementBalance = {
  id: string;
  employeeId: string;
  date: Date;
  amount: number;
  deductions: { amount: number }[];
  manualPayments?: { amount: number }[];
};
export function settlementLeft(row: SettlementBalance) {
  return Math.max(0, row.amount - row.deductions.reduce((sum, p) => sum + p.amount, 0) - (row.manualPayments ?? []).reduce((sum, p) => sum + p.amount, 0));
}
export function canReviseAutomaticSettlement(row: { automatic: boolean; deductions: unknown[]; manualPayments: unknown[] }) {
  return row.automatic && row.deductions.length === 0 && row.manualPayments.length === 0;
}
export function validateSettlementPayments(
  selections: Record<string, number>,
  rows: SettlementBalance[],
  end: Date,
) {
  for (const [id, amount] of Object.entries(selections)) {
    const row = rows.find((r) => r.id === id);
    if (!Number.isSafeInteger(amount) || amount <= 0 || !row || row.date < SETTLEMENT_PENDING_START || row.date > end)
      return "Pilih selisih setoran mulai 16 November 2026 sampai akhir periode milik karyawan ini.";
    if (amount > settlementLeft(row))
      return "Potongan selisih setoran melebihi sisa yang belum dipotong.";
  }
  return null;
}
