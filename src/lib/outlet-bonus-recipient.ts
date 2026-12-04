import type { Prisma } from "@/generated/prisma/client";
import { isTrainingLeader } from "@/lib/training";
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
    include: { trainingLeader: { select: { id: true, fullName: true, isTrainee: true, position:true } } },
  });
  if (!day || !isWorkingSchedule(day.status) || !row.outletId || day.outletId !== row.outletId)
    throw new BonusSyncError("Bonus omset training memerlukan jadwal kerja pada outlet dan tanggal yang sama.");
  if (day.trainingMode === "INDEPENDENT") return { employeeId: crew.id, employeeName: crew.fullName };
  if (day.trainingMode !== "WITH_LEADER" || !day.trainingLeader || day.trainingLeader.isTrainee || !isTrainingLeader(day.trainingLeader))
    throw new BonusSyncError("Lengkapi jenis training dan leader pendamping pada jadwal.");
  return { employeeId: day.trainingLeader.id, employeeName: day.trainingLeader.fullName };
}
