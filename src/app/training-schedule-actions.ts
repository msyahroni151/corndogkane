"use server";
import { syncOutletBonus, BonusSyncError } from "@/lib/outlet-bonus-ledger";
import { requireAccess } from "@/lib/auth";
import { managementScope } from "@/lib/employee-management";
import { allocateBusinessId } from "@/lib/business-id";
import { getPrisma } from "@/lib/db";
import { outletHoursForDate } from "@/lib/outlet-settings";
import { isBackupEmployee, parseCivilDate } from "@/lib/placements";
import { isWorkingSchedule } from "@/lib/schedules";
import { refreshScheduleViews } from "@/lib/schedule-revalidation";
import type { FormState } from "@/lib/form-state";
class TrainingInputError extends Error {}
export async function saveTrainingSchedule(_: FormState, form: FormData): Promise<FormState> {
  const get = (key: string) => String(form.get(key) || "").trim();
  const id = get("id");
  const actor = await requireAccess("jadwal", id ? "edit" : "create");
  if (managementScope(actor) === "NONE") return { error: "Jadwal training hanya dapat dikelola HR atau General Manager." };
  try {
    const date = parseCivilDate(get("date")), mode = get("trainingMode"), status = get("status");
    if (!["INDEPENDENT", "WITH_LEADER"].includes(mode)) throw new TrainingInputError("Pilih jenis training.");
    if (!["KERJA", "LIBUR"].includes(status)) throw new TrainingInputError("Pilih status Kerja atau Libur.");
    const name = get("traineeName").replace(/\s+/g, " ").toUpperCase();
    if (!get("employeeId") && (!name || name.length > 100)) throw new TrainingInputError("Isi nama peserta training, maksimal 100 karakter.");
    if (get("notes").length > 2000) throw new TrainingInputError("Catatan maksimal 2000 karakter.");
    await getPrisma().$transaction(async tx => {
      // Serialize participant lookup/creation, attendance and payroll through the same identity.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"training-name:" + name}))`;
      let participant = get("employeeId")
        ? await tx.employee.findUnique({ where: { id: get("employeeId") } })
        : await tx.employee.findFirst({ where: { isTrainee: true, fullName: { equals: name, mode: "insensitive" } } });
      if (participant && (!participant.isTrainee || !participant.active)) throw new TrainingInputError("Pilih peserta training aktif. Karyawan kontrak menggunakan pengisian crew reguler.");
      if (!participant) participant = await tx.employee.create({ data: {
        id: await allocateBusinessId(tx, "trainee"), isTrainee: true, fullName: name,
        department: "OPERASIONAL OUTLET", position: "CREW OUTLET", employeeType: "HARIAN", salaryBasis: "HARIAN", employmentStatus: "TRAINING",
      } });
      const employeeId = participant.id;
      await tx.$executeRaw`SELECT id FROM employees WHERE id=${employeeId} FOR UPDATE`;
      const old = id ? await tx.schedule.findUnique({ where: { id }, include: { attendance: true } }) : null;
      if (id && (!old || old.employeeId !== employeeId || !old.trainingMode || old.updatedAt.toISOString() !== get("version"))) throw new TrainingInputError("Jadwal berubah. Tutup popup dan muat ulang.");
      if (old && +old.date !== +date) throw new TrainingInputError("Tanggal jadwal tersimpan tidak dapat diganti.");
      if (old?.attendance) throw new TrainingInputError("Jadwal sudah memiliki absensi. Koreksi absensi melalui Rekap Absen.");
      if (await tx.payroll.findFirst({ where: { employeeId, status: "PAID", startDate: { lte: date }, endDate: { gte: date } } })) throw new TrainingInputError("Periode sudah dibayar. Jadwal training dikunci.");
      if (await tx.schedule.findFirst({ where: { employeeId, date, ...(id ? { id: { not: id } } : {}) } })) throw new TrainingInputError("Peserta sudah memiliki jadwal pada tanggal ini. Klik nama peserta untuk mengedit.");
      const outletId = get("outletId");
      await tx.$executeRaw`SELECT id FROM outlets WHERE id=${outletId} FOR SHARE`;
      const outlet = await tx.outlet.findUnique({ where: { id: outletId }, include: { area: true } });
      if (!outlet?.active || outlet.closed || !outlet.area.active || outlet.areaId !== get("areaId")) throw new TrainingInputError("Pilih outlet dan area aktif yang sesuai.");
      const hours = outletHoursForDate(outlet.operatingHours, date);
      if (status === "KERJA" && hours.closed) throw new TrainingInputError("Outlet tutup pada tanggal ini.");
      if (mode === "INDEPENDENT" && !outlet.dailyRate) throw new TrainingInputError("Lengkapi tarif harian di Master Outlet terlebih dahulu.");
      const leaderId = mode === "WITH_LEADER" ? get("trainingLeaderId") : null;
      if (mode === "WITH_LEADER") {
        if (!leaderId) throw new TrainingInputError("Pilih leader pendamping.");
        await tx.$executeRaw`SELECT id FROM employees WHERE id=${leaderId} FOR UPDATE`;
        const leader = await tx.employee.findUnique({ where: { id: leaderId } });
        const assignment = await tx.schedule.findUnique({ where: { employeeId_date: { employeeId: leaderId, date } } });
        if (!leader?.active || leader.isTrainee || !isBackupEmployee(leader)) throw new TrainingInputError("Pendamping harus Leader Crew aktif.");
        if (status === "KERJA" && (!assignment || !isWorkingSchedule(assignment.status) || assignment.outletId !== outletId)) throw new TrainingInputError("Leader harus memiliki jadwal kerja di outlet dan tanggal yang sama.");
      }
      const placement = old ? null : await tx.placement.create({ data: {
        employeeId, employeeName: participant.fullName, role: "REGULER", startDate: date, endDate: date,
        outletId, outletName: outlet.name, areaId: outlet.areaId, areaName: outlet.area.name, areaColor: outlet.area.color, createdById: actor.id,
      } });
      const data = {
        trainingMode: mode, trainingLeaderId: leaderId, status: status as "KERJA" | "LIBUR", outletId, outletName: outlet.name,
        outletDailyRate: outlet.dailyRate, areaName: outlet.area.name, areaColor: outlet.area.color,
        startMinutes: status === "KERJA" ? hours.startMinutes : null, endMinutes: status === "KERJA" ? hours.endMinutes : null, notes: get("notes"),
      };
      if (old) await tx.schedule.update({ where: { id }, data });
      else await tx.schedule.create({ data: { ...data, employeeId, employeeName: participant.fullName, date, role: "REGULER", placementId: placement!.id, createdById: actor.id } });
      const recaps = await tx.outletOperation.findMany({where:{crewId:employeeId,date}});
      for (const recap of recaps) await syncOutletBonus(tx,recap,actor.id);
    }, { timeout: 20000 });
  } catch (e) { return { error: e instanceof TrainingInputError || e instanceof BonusSyncError ? e.message : "Training belum tersimpan. Periksa data dan coba lagi." }; }
  refreshScheduleViews();
  return { success: "Jadwal training tersimpan. Isi absensi untuk menghitung upah di Payroll." };
}
