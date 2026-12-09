import { latenessReference, type LatenessReview } from "@/lib/lateness-review";
import { trainingRate } from "@/lib/training";
import { attendanceSummary } from "@/lib/attendance";
import { isWarehouse } from "@/lib/schedules";
export type PayrollDay = {
  actualOpening?: { operationId: string; assigned: boolean; opening?: boolean };
  portalCaptures?: LatenessReview[];
  trainingMode?: string | null;
  id: string;
  employeeId: string;
  date: Date;
  role: string;
  status: string;
  shift: string | null;
  outletId?: string | null;
  outletName: string | null;
  outletDailyRate?: number | null;
  location: string | null;
  startMinutes: number | null;
  endMinutes: number | null;
  attendance: {
    status: string;
    checkInMinutes: number | null;
    checkOutMinutes: number | null;
    checkInNextDay: boolean;
    checkOutNextDay: boolean;
    lateFineWaiver?: string | null;
  } | null;
};
export type PayLine = {
  latenessReference?: string;
  trainingMode?: string;
  date: string;
  outlet: string;
  outletId?: string | null;
  units: number;
  rate: number;
  base: number;
  backup: number;
  standby: number;
  solo: number;
  fine: number;
  validation: string;
};
export function payrollLines(
  days: PayrollDay[],
  coworkers: PayrollDay[],
  dailyRate: number,
  backupRate: number,
  sales: Record<string, number>,
) {
  return days.map((day): PayLine => {
    const date = day.date.toISOString().slice(0, 10),
      summary = attendanceSummary(day, day.attendance);
    let rate = trainingRate(day.trainingMode, isWarehouse(day.role) ? 80000 : (day.outletDailyRate ?? dailyRate));
    if (summary.paidUnits && !isWarehouse(day.role) && day.trainingMode !== "WITH_LEADER") {
      if (day.outletName?.trim().toUpperCase() === "CIJERAH" && date >= "2026-10-01") {
        if (!Object.hasOwn(sales, date))
          throw Error(
            `Rekap omzet CIJERAH tanggal ${date} belum tersedia atau belum dikonfirmasi di Monitoring Outlet.`,
          );
        rate = sales[date] >= 800000 ? 100000 : 95000;
      } else if (!rate)
        throw Error(
          "Tarif harian belum tersedia. Periksa tarif di Master Outlet atau gaji harian di Data Karyawan.",
        );
    }
    let solo = 0;
    const a = day.attendance;
    const complete =
      a?.status === "HADIR" &&
      summary.paidUnits === 1 &&
      a.checkOutMinutes !== null &&
      day.endMinutes !== null &&
      a.checkOutMinutes + (a.checkOutNextDay ? 1440 : 0) >=
        day.endMinutes + (day.endMinutes <= (day.startMinutes ?? 0) ? 1440 : 0);
    if (isWarehouse(day.role) && complete && ["S1", "S2"].includes(day.shift || "")) {
      const otherPresent = coworkers.some(
        (other) =>
          other.employeeId !== day.employeeId &&
          other.date.getTime() === day.date.getTime() &&
          isWarehouse(other.role) &&
          (other.location || "GUDANG") === (day.location || "GUDANG") &&
          (other.shift === day.shift || other.shift === "FULL") &&
          attendanceSummary(other, other.attendance).paidUnits > 0,
      );
      if (!otherPresent) solo = 20000;
    }
    return {
      ...(day.trainingMode ? { trainingMode: day.trainingMode } : {}),
      ...(latenessReference(day.portalCaptures, day.attendance?.lateFineWaiver) ? { latenessReference: latenessReference(day.portalCaptures, day.attendance?.lateFineWaiver) } : {}),
      date,
      outletId: day.outletId ?? null,
      outlet: day.outletName || day.location || "—",
      units: summary.paidUnits,
      rate,
      base: Math.round(summary.paidUnits * rate),
      backup: day.role === "BACKUP" && summary.paidUnits > 0 ? backupRate : 0,
      standby: day.role === "BACKUP" && day.status === "STANBY" ? 50000 : 0,
      solo,
      fine: summary.lateFine,
      validation: day.actualOpening ? (day.actualOpening.assigned ? summary.validation + (day.actualOpening.opening === false ? " · Outlet aktual sesuai rekap admin" : " · Openingan sesuai rekap admin") : "Tidak bertugas · rekap Openingan admin") : summary.validation,
    };
  });
}
export const payrollStatuses = { DRAFT: "Draft", PAID: "Sudah dibayar", CANCELLED: "Dibatalkan" };

export function payrollWageRows(lines: Pick<PayLine, "base" | "trainingMode">[], total: number): [string, number][] {
  if (!lines.some(line => line.trainingMode)) return [["Upah dasar", total]];
  const leader = lines.filter(line => line.trainingMode === "WITH_LEADER").reduce((sum, line) => sum + line.base, 0);
  const independent = lines.filter(line => line.trainingMode === "INDEPENDENT").reduce((sum, line) => sum + line.base, 0);
  return [
    ["Upah training dengan leader", leader],
    ["Upah training mandiri", independent],
    ...(total > leader + independent ? [["Upah dasar", total - leader - independent] as [string, number]] : []),
  ];
}
