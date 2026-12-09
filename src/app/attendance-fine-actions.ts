"use server";
import { requireAccess } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { lockSchedule, ScheduleOutletError } from "@/lib/schedule-outlet";
import { isWorkingSchedule } from "@/lib/schedules";
import { refreshScheduleViews } from "@/lib/schedule-revalidation";
import type { FormState } from "@/lib/form-state";

/** Payroll fine appeals never change punches, presence, or the original photo review. */
export async function saveLateFine(_: FormState, form: FormData): Promise<FormState> {
  await requireAccess("absensi", "edit");
  const user = await requireAccess("payroll", "create");
  const get = (name: string) => String(form.get(name) || "").trim();
  const waiver = get("lateFineWaiver");
  if (waiver.length > 500) return { error: "Alasan pembebasan denda maksimal 500 karakter." };
  try {
    await getPrisma().$transaction(async tx => {
      const day = await lockSchedule(tx, get("scheduleId"));
      if (day.updatedAt.toISOString() !== get("scheduleVersion")) throw new ScheduleOutletError("Jadwal sudah berubah. Tampilkan pratinjau payroll terbaru.");
      if (!day.attendance || day.attendance.updatedAt.toISOString() !== get("version")) throw new ScheduleOutletError("Absensi sudah berubah. Tampilkan pratinjau payroll terbaru.");
      if (!isWorkingSchedule(day.status) || !["HADIR", "SETENGAH_HARI"].includes(day.attendance.status) || day.attendance.checkInMinutes === null) throw new ScheduleOutletError("Pembebasan denda hanya untuk kehadiran yang memiliki check-in. Koreksi kehadiran melalui menu Absensi HR.");
      if (await tx.payroll.findFirst({ where: { employeeId: day.employeeId, status: "PAID", startDate: { lte: day.date }, endDate: { gte: day.date } } })) throw new ScheduleOutletError("Denda periode payroll yang sudah dibayar tidak dapat diubah.");
      await tx.attendance.update({ where: { scheduleId: day.id }, data: { lateFineWaiver: waiver || null, updatedById: user.id } });
    }, { timeout: 10000 });
  } catch (error) {
    return { error: error instanceof ScheduleOutletError ? error.message : "Denda belum tersimpan. Periksa koneksi dan coba kembali." };
  }
  refreshScheduleViews();
  return { success: "Denda diperbarui. Jam check-in dan check-out tetap." };
}
