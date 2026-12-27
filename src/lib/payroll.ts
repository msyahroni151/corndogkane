import { warehouseWageRows } from "@/lib/warehouse-payroll-breakdown";
import { latenessReference, type LatenessReview } from "@/lib/lateness-review";
import { trainingRate } from "@/lib/training";
import { attendanceSummary } from "@/lib/attendance";
import { isWarehouse, isWorkingSchedule } from "@/lib/schedules";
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
  overtime?: number;
  overtimeMinutes?: number;
  warehouseDetail?: {
    shift: string | null;
    payKind: "normal" | "double-full" | "double-solo" | "partial" | "unpaid";
    scheduledEnd: number | null;
    actualOut: number | null;
    actualOutNextDay: boolean;
    overtimePaidMinutes: number;
  };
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
    const warehouse = isWarehouse(day.role);
    const decemberPolicy = date >= "2026-12-01";
    const actualOut = a?.checkOutMinutes == null ? null : a.checkOutMinutes + (a.checkOutNextDay ? 1440 : 0);
    const scheduledOut = day.endMinutes == null ? null : day.endMinutes + (day.endMinutes <= (day.startMinutes ?? 0) ? 1440 : 0);
    const complete = a?.status === "HADIR" && summary.paidUnits > 0 && actualOut !== null && scheduledOut !== null && actualOut >= scheduledOut;
    // Staffing follows HR's working roster from December onward. A pending attendance
    // record never makes a scheduled coworker disappear; own wages still require attendance.
    const countsAsCrew = (other: PayrollDay) => decemberPolicy
      ? isWorkingSchedule(other.status)
      : attendanceSummary(other, other.attendance).paidUnits > 0;
    const hasCoworker = (shift: string) => coworkers.some(other =>
      other.employeeId !== day.employeeId && other.date.getTime() === day.date.getTime() &&
      isWarehouse(other.role) && (other.location || "GUDANG") === (day.location || "GUDANG") &&
      (other.shift === shift || other.shift === "FULL") && countsAsCrew(other)
    );
    const staffedCrew = (shift: string) => new Set([day, ...coworkers].filter(other =>
      other.date.getTime() === day.date.getTime() && isWarehouse(other.role) &&
      (other.location || "GUDANG") === (day.location || "GUDANG") &&
      (other.shift === shift || other.shift === "FULL") && countsAsCrew(other)
    ).map(other => other.employeeId)).size;
    const doubleSoloShift = decemberPolicy && warehouse && summary.paidUnits === 1 &&
      ["S1", "S2"].includes(day.shift || "") && staffedCrew("S1") === 1 && staffedCrew("S2") === 1;
    // Different crew can each cover one solo shift. Double the wage, not the attendance days.
    if (doubleSoloShift) rate *= 2;
    if (warehouse && !doubleSoloShift && complete && summary.paidUnits === 1 && ["S1", "S2"].includes(day.shift || "")) {
      if (!hasCoworker(day.shift!)) solo = 20000;
    }
    if (decemberPolicy && warehouse && complete && summary.paidUnits === 2 && day.shift === "FULL") {
      // Both shifts alone: double wages only. One shared shift: bonus for the solo shift.
      if (hasCoworker("S1") !== hasCoworker("S2")) solo = 20000;
    }
    const overtimeMinutes = decemberPolicy && warehouse && a?.status === "HADIR" && summary.paidUnits > 0 && actualOut !== null && scheduledOut !== null
      ? Math.max(0, actualOut - scheduledOut) : 0;
    // Pay complete half-hour blocks only; leftover minutes never round upward.
    const overtime = Math.floor(overtimeMinutes / 30) * 5000;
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
      ...(decemberPolicy && warehouse ? { overtime, overtimeMinutes } : {}),
      ...(warehouse ? { warehouseDetail: {
        shift: day.shift,
        payKind: summary.paidUnits === 0 ? "unpaid" as const : doubleSoloShift ? "double-solo" as const : summary.paidUnits === 2 ? "double-full" as const : summary.paidUnits < 1 ? "partial" as const : "normal" as const,
        scheduledEnd: day.endMinutes,
        actualOut: a?.checkOutMinutes ?? null,
        actualOutNextDay: a?.checkOutNextDay ?? false,
        overtimePaidMinutes: Math.floor(overtimeMinutes / 30) * 30,
      } } : {}),
      fine: summary.lateFine,
      validation: day.actualOpening ? (day.actualOpening.assigned ? summary.validation + (day.actualOpening.opening === false ? " · Outlet aktual sesuai rekap admin" : " · Openingan sesuai rekap admin") : "Tidak bertugas · rekap Openingan admin") : summary.validation + (doubleSoloShift ? " · Jadwal HR: shift pagi dan malam masing-masing sendiri; upah dua kali" : ""),
    };
  });
}
export const payrollStatuses = { DRAFT: "Draft", PAID: "Sudah dibayar", CANCELLED: "Dibatalkan" };

export function payrollWageRows(lines: (Pick<PayLine, "base" | "trainingMode"> & Partial<PayLine>)[], total: number, warehouse = false): [string, number][] {
  if ((warehouse || lines.some(line => line.warehouseDetail)) && !lines.some(line => line.trainingMode)) return warehouseWageRows(lines as PayLine[], total);
  if (!lines.some(line => line.trainingMode)) return [["Upah dasar", total]];
  const leader = lines.filter(line => line.trainingMode === "WITH_LEADER").reduce((sum, line) => sum + line.base, 0);
  const independent = lines.filter(line => line.trainingMode === "INDEPENDENT").reduce((sum, line) => sum + line.base, 0);
  return [
    ["Upah training dengan leader", leader],
    ["Upah training mandiri", independent],
    ...(total > leader + independent ? [["Upah dasar", total - leader - independent] as [string, number]] : []),
  ];
}
