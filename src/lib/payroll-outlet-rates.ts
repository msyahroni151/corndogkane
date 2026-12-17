import { isWarehouse } from "@/lib/schedules";

/** Resolve live rates for unpaid calculations only. Saved paid payrolls are archives. */
export function withCurrentOutletRates<T extends {
  role: string;
  trainingMode?: string | null;
  outletId?: string | null;
  outletDailyRate?: number | null;
}>(days: T[], rates: ReadonlyMap<string, number | null>): T[] {
  return days.map(day => {
    if (isWarehouse(day.role) || day.trainingMode === "WITH_LEADER" || !day.outletId || !rates.has(day.outletId)) return day;
    return { ...day, outletDailyRate: rates.get(day.outletId) ?? null };
  });
}
