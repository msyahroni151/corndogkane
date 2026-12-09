import type { Prisma } from "@/generated/prisma/client";
import type { PayrollDay } from "@/lib/payroll";
import { isWarehouse, isWorkingSchedule } from "@/lib/schedules";

export type OpeningActual = {
  id: string; date: Date; updatedAt: Date; outletId: string; outletName: string;
  isOpening: boolean;
  crewId: string; openingCrewId: string | null; bonusDailyRate: number | null;
  outlet: { dailyRate: number | null };
};
export class OpeningActualError extends Error {}

export async function loadOpeningActuals(db: Pick<Prisma.TransactionClient, "outletOperation">, employeeId: string, endDate: Date, outletIds: string[]) {
  const select = { id: true, date: true, updatedAt: true, isOpening: true, outletId: true, outletName: true, crewId: true, openingCrewId: true, bonusDailyRate: true, outlet: { select: { dailyRate: true } } } as const;
  const opening = await db.outletOperation.findMany({
    where: { isOpening: true, date: { lte: endDate }, OR: [{ crewId: employeeId }, { openingCrewId: employeeId }, { outletId: { in: outletIds } }] },
    select,
    orderBy: [{ date: "asc" }, { id: "asc" }],
  });
  if (!opening.length) return opening;
  // A planned Openingan crew may actually have covered another, regular outlet that day.
  const regular = await db.outletOperation.findMany({ where: { isOpening: false, crewId: employeeId, date: { in: opening.map(row => row.date) } }, select, orderBy: [{ date: "asc" }, { id: "asc" }] });
  return [...opening, ...regular];
}

/** Use the actual outlet/crew for wages, while preserving HR's original attendance and punches. */
export function applyOpeningActuals<T extends PayrollDay>(days: T[], actuals: OpeningActual[]): (T & { actualOpening?: { operationId: string; assigned: boolean; opening?: boolean } })[] {
  return days.map(day => {
    if (isWarehouse(day.role) || day.trainingMode) return day;
    const sameDate = actuals.filter(row => +row.date === +day.date);
    const assigned = sameDate.filter(row => row.isOpening && (row.crewId === day.employeeId || row.openingCrewId === day.employeeId));
    if (assigned.length > 1) throw new OpeningActualError("Crew tercatat di lebih dari satu rekap Openingan pada hari yang sama. Periksa rekap admin sebelum membuat payroll.");
    const actual = assigned[0];
    if (actual) return {
      ...day, status: "OPENINGAN", outletId: actual.outletId, outletName: actual.outletName,
      outletDailyRate: actual.bonusDailyRate ?? actual.outlet.dailyRate,
      actualOpening: { operationId: actual.id, assigned: true },
    };
    const replaced = sameDate.find(row => row.isOpening && row.outletId === day.outletId);
    if (replaced && isWorkingSchedule(day.status)) {
      const otherWork = sameDate.filter(row => !row.isOpening && row.crewId === day.employeeId);
      if (otherWork.length > 1) throw new OpeningActualError("Ada lebih dari satu rekap outlet aktual untuk crew pada tanggal yang sama. Periksa rekap admin sebelum membuat payroll.");
      if (otherWork[0]) return { ...day, status: "KERJA", outletId: otherWork[0].outletId, outletName: otherWork[0].outletName, outletDailyRate: otherWork[0].bonusDailyRate ?? otherWork[0].outlet.dailyRate, actualOpening: { operationId: otherWork[0].id, assigned: true, opening: false } };
      return { ...day, status: "LIBUR", actualOpening: { operationId: replaced.id, assigned: false } };
    }
    return day;
  });
}
