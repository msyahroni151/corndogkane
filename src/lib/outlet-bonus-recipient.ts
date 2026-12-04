import type { Prisma } from "@/generated/prisma/client";
import { isWorkingSchedule } from "@/lib/schedules";
export class BonusSyncError extends Error {}

/** Keep the outlet's responsible crew intact; only the bonus beneficiary changes. */
export async function resolveOutletBonusRecipient(tx: Prisma.TransactionClient, row: {
  crewId: string; crewName: string; date: Date; outletId?: string | null;
}) {
  const crew = await tx.employee.findUnique({ where: { id: row.crewId }, select: { id: true, fullName: true, isTrainee: true } });
  if (!crew) throw new BonusSyncError("Crew penerima bonus omset tidak ditemukan.");
  if (!crew.isTrainee) return { employeeId: crew.id, employeeName: row.crewName };
  await tx.$executeRaw`SELECT id FROM employees WHERE id=${crew.id} FOR UPDATE`;
  const day = await tx.schedule.findUnique({
    where: { employeeId_date: { employeeId: crew.id, date: row.date } },
    include: { trainingLeader: { select: { id: true, fullName: true, isTrainee: true } } },
  });
  if (!day || !isWorkingSchedule(day.status) || !row.outletId || day.outletId !== row.outletId)
    throw new BonusSyncError("Bonus omset training memerlukan jadwal kerja pada outlet dan tanggal yang sama.");
  if (day.trainingMode === "INDEPENDENT") return { employeeId: crew.id, employeeName: crew.fullName };
  if (day.trainingMode !== "WITH_LEADER" || !day.trainingLeader || day.trainingLeader.isTrainee)
    throw new BonusSyncError("Lengkapi jenis training dan leader pendamping pada jadwal.");
  const leaderDay = await tx.schedule.findUnique({ where: { employeeId_date: { employeeId: day.trainingLeader.id, date: row.date } } });
  if (!leaderDay || !isWorkingSchedule(leaderDay.status) || leaderDay.outletId !== row.outletId || leaderDay.role !== "BACKUP")
    throw new BonusSyncError("Leader pendamping harus dijadwalkan bekerja di outlet dan tanggal yang sama.");
  return { employeeId: day.trainingLeader.id, employeeName: day.trainingLeader.fullName };
}
