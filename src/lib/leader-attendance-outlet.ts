import type { Prisma } from "@/generated/prisma/client";
import { PortalInputError } from "@/lib/portal-input-error";
import { outletHoursForDate } from "@/lib/outlet-settings";
import { isWorkingSchedule } from "@/lib/schedules";

export async function lockLeaderAttendanceOutlets(tx: Prisma.TransactionClient, employeeId: string, scheduleId: string, outletId: unknown) {
  if (typeof outletId !== "string" || !outletId || outletId.length > 200)
    throw new PortalInputError("Pilih outlet bertugas sebelum mengambil foto absen.");
  const schedule = await tx.schedule.findFirst({ where: { id: scheduleId, employeeId } });
  if (!schedule) throw new PortalInputError("Jadwal tidak tersedia untuk akun Anda.");
  // Use POS's lock order: outlet/day first, then employee and schedule.
  for (const id of [...new Set([outletId, schedule.outletId].filter((id): id is string => !!id))].sort())
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id + "|" + schedule.date.toISOString().slice(0, 10)},0))`;
  return { outletId, scheduleVersion: schedule.updatedAt.toISOString() };
}

export async function selectLeaderAttendanceOutlet(
  tx: Prisma.TransactionClient,
  schedule: Prisma.ScheduleGetPayload<{ include: { attendance: true } }>,
  selection: { outletId: string; scheduleVersion: string },
) {
  if (schedule.updatedAt.toISOString() !== selection.scheduleVersion)
    throw new PortalInputError("Jadwal sudah berubah. Muat ulang sebelum absen.");
  if (!isWorkingSchedule(schedule.status) || !["BACKUP", "REGULER"].includes(schedule.role))
    throw new PortalInputError("Pilihan outlet memerlukan jadwal kerja leader outlet.");
  if (schedule.attendance || await tx.portalCapture.findFirst({ where: { scheduleId: schedule.id, kind: "IN" }, select: { id: true } }))
    throw new PortalInputError("Absen masuk sudah tercatat. Hubungi HR untuk koreksi outlet.");
  if (await tx.payroll.findFirst({ where: { employeeId: schedule.employeeId, status: "PAID", startDate: { lte: schedule.date }, endDate: { gte: schedule.date } }, select: { id: true } }))
    throw new PortalInputError("Periode absensi sudah ditutup payroll.");
  await tx.$executeRaw`SELECT id FROM outlets WHERE id=${selection.outletId} FOR SHARE`;
  const outlet = await tx.outlet.findUnique({ where: { id: selection.outletId }, include: { area: true } });
  if (!outlet?.active || outlet.closed || !outlet.area.active)
    throw new PortalInputError("Pilih outlet aktif yang tersedia di Master Outlet.");
  if ((await tx.outletDailyStatus.findUnique({ where: { outletId_date: { outletId: outlet.id, date: schedule.date } } }))?.closed)
    throw new PortalInputError("Outlet tercatat tutup pada tanggal ini. Pilih outlet bertugas yang buka.");
  let hours;
  try { hours = outletHoursForDate(outlet.operatingHours, schedule.date); }
  catch { throw new PortalInputError("Jam operasional outlet belum diatur. Hubungi HR."); }
  if (hours.closed) throw new PortalInputError("Outlet tutup pada jadwal hari ini.");
  if (schedule.outletId !== outlet.id && await tx.saleTransaction.findFirst({ where: { crewId: schedule.employeeId, date: schedule.date }, select: { id: true } }))
    throw new PortalInputError("Sudah ada transaksi pada tanggal ini. Hubungi HR untuk memindahkan outlet beserta transaksinya.");
  return tx.schedule.update({
    where: { id: schedule.id },
    data: { outletId: outlet.id, outletName: outlet.name, outletDailyRate: outlet.dailyRate,
      areaName: outlet.area.name, areaColor: outlet.area.color,
      startMinutes: hours.startMinutes, endMinutes: hours.endMinutes },
    include: { attendance: true },
  });
}
