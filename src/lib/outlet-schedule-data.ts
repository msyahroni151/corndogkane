import "server-only";
import { getPrisma } from "@/lib/db";
import { parseCivilDate } from "@/lib/placements";
import { outletSchedulePeriods } from "@/lib/outlet-schedule-status";
import type { Prisma } from "@/generated/prisma/client";

const workingSchedule = {
  status: { in: ["KERJA", "OPENINGAN"] },
  role: { not: "CREW_GUDANG" },
} satisfies Prisma.ScheduleWhereInput;

export async function hasOutletWorkSchedule(
  db: Pick<Prisma.TransactionClient, "schedule">,
  outletId: string,
  date: Date,
) {
  return !!(await db.schedule.findFirst({
    where: { ...workingSchedule, outletId, date },
    select: { id: true },
  }));
}

export async function readOutletSchedulePeriods(ids: string[], from: string, to: string) {
  const rows = ids.length
    ? await getPrisma().schedule.findMany({
        where: {
          outletId: { in: ids },
          date: { gte: parseCivilDate(from), lte: parseCivilDate(to) },
          ...workingSchedule,
        },
        select: {
          outletId: true,
          date: true,
          status: true,
          role: true,
          employeeName: true,
          employee: { select: { employeeCode: true } },
        },
        orderBy: [{ date: "asc" }, { employeeName: "asc" }],
      })
    : [];
  return outletSchedulePeriods(
    ids,
    from,
    to,
    rows.map((r) => ({
      outletId: r.outletId,
      date: r.date.toISOString().slice(0, 10),
      status: r.status,
      role: r.role,
      crewName: r.employee.employeeCode?.trim() || r.employeeName,
    })),
  );
}
