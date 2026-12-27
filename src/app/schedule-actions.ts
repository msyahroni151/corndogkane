"use server";
import { saveScheduleOutlet, ScheduleOutletError } from "@/lib/schedule-outlet";
import { refreshScheduleViews } from "@/lib/schedule-revalidation";
import { parseRegularSchedule } from "@/lib/regular-schedules";
import { parseBackupSchedule } from "@/lib/backup-schedules";
import type { Prisma } from "@/generated/prisma/client";
import { outletHoursForDate } from "@/lib/outlet-settings";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { employeeGroup, isBackupEmployee, parseCivilDate } from "@/lib/placements";
import { leaderHomeAreaName } from "@/lib/leader-home-area";
import { gridScheduleForm } from "@/lib/grid-schedule";
import {
  canEditScheduleFromAttendance,
  isWarehouse,
  isWorkingSchedule,
  parseTime,
  shiftTimes,
} from "@/lib/schedules";
import type { FormState } from "@/lib/form-state";
import type { WarehouseShift, ScheduleStatus } from "@/generated/prisma/client";
function invalid(message: string): never {
  const e = new Error(message);
  e.name = "ScheduleValidation";
  throw e;
}
function failure(e: unknown): FormState {
  return {
    error:
      e instanceof Error && e.name === "ScheduleValidation"
        ? e.message
        : "Jadwal belum tersimpan. Periksa data dan koneksi, lalu coba lagi.",
  };
}
async function checkPortalLeave(
  tx: Prisma.TransactionClient,
  employeeId: string,
  rows: { date: Date | string; status?: string }[],
) {
  const active = rows
    .filter((row) => row.status !== "LIBUR")
    .map((row) => ({ ...row, date: new Date(row.date) }));
  if (!active.length) return;
  const dates = active.map((row) => row.date.getTime());
  const leave = await tx.portalLeave.findFirst({
    where: {
      employeeId,
      status: "APPROVED",
      startDate: { lte: new Date(Math.max(...dates)) },
      endDate: { gte: new Date(Math.min(...dates)) },
    },
  });
  const leaves = leave
    ? await tx.portalLeave.findMany({
        where: {
          employeeId,
          status: "APPROVED",
          startDate: { lte: new Date(Math.max(...dates)) },
          endDate: { gte: new Date(Math.min(...dates)) },
        },
      })
    : [];
  if (active.some((row) => leaves.some((l) => row.date >= l.startDate && row.date <= l.endDate)))
    invalid(
      "Tanggal bertugas berbenturan dengan cuti/izin yang disetujui. Sesuaikan tanggal kerja atau libur sebelum menyimpan.",
    );
}
export async function createSchedules(_: FormState, form: FormData): Promise<FormState> {
  await requireAccess("jadwal", "create");
  const user = await requireAccess("jadwal");
  const get = (key: string) => String(form.get(key) || "").trim();
  if (get("scheduleMode") === "backup") return createOutletScheduleRows(form, user.id, false);
  if (get("scheduleMode") === "regular-periods")
    return createOutletScheduleRows(form, user.id, true);
  let start: Date,
    end: Date,
    holidays: Date[],
    standbyDates: Date[] = [];
  const explicitStandby = get("standbyMode") === "dates";
  const requestedStatus = get("status");
  if (!["KERJA", "STANBY"].includes(requestedStatus))
    return { error: "Pilih status Kerja atau Stanby." };
  try {
    start = parseCivilDate(get("startDate"));
    end = parseCivilDate(get("endDate"));
    if (end < start || end.getTime() - start.getTime() > 30 * 86400000)
      throw Error("Periode jadwal maksimal 31 hari dan tanggal selesai tidak boleh sebelum mulai.");
    holidays = form
      .getAll("holiday")
      .map((v) => String(v).trim())
      .filter(Boolean)
      .map((v) => parseCivilDate(v));
    standbyDates = form
      .getAll("standby")
      .map((v) => String(v).trim())
      .filter(Boolean)
      .map(parseCivilDate);
    if (standbyDates.some((d) => d < start || d > end))
      throw Error("Tanggal standby harus berada di dalam periode jaga.");
    const allDates = [...holidays, ...standbyDates].map((d) => d.getTime());
    if (new Set(allDates).size !== allDates.length)
      throw Error("Tanggal libur dan standby tidak boleh berulang atau sama.");
    if (explicitStandby && requestedStatus === "STANBY" && !standbyDates.length)
      throw Error("Pilih minimal satu tanggal standby.");
    if (holidays.some((d) => d < start || d > end))
      throw Error("Tanggal libur khusus harus berada di dalam periode jaga.");
    if (new Set(holidays.map((d) => d.getTime())).size !== holidays.length)
      throw Error("Tanggal libur khusus tidak boleh berulang.");
  } catch (e) {
    return { error: (e as Error).message };
  }
  try {
    await getPrisma().$transaction(
      async (tx) => {
        const employeeId = get("employeeId");
        await tx.$executeRaw`SELECT id FROM employees WHERE id=${employeeId} FOR UPDATE`;
        const employee = await tx.employee.findUnique({ where: { id: employeeId } });
        const group = employee && employeeGroup(employee);
        if (employee?.isTrainee) invalid("Gunakan tombol + Training pada tabel jadwal untuk peserta training.");
        if (!employee || !group) invalid("Pilih karyawan outlet atau gudang yang aktif.");
        const warehouse = group === "warehouse";
        if (warehouse && (requestedStatus === "STANBY" || standbyDates.length > 0))
          invalid(
            "Status Standby dan Openingan berlaku untuk karyawan outlet. Gudang menggunakan status Kerja.",
          );
        if (
          await tx.payroll.findFirst({
            where: { employeeId, status: "PAID", startDate: { lte: end }, endDate: { gte: start } },
          })
        )
          invalid(
            "Periode ini sudah diarsipkan sebagai payroll dibayar. Jadwal baru tidak dapat ditambahkan.",
          );
        if (await tx.schedule.findFirst({ where: { employeeId, date: { gte: start, lte: end } } }))
          invalid(
            "Sudah ada jadwal pada periode ini. Ubah melalui tombol Edit; data sebelumnya tidak ditimpa.",
          );
        const outletId = get("outletId");
        if (warehouse && outletId) invalid("Jadwal gudang tidak menggunakan outlet.");
        if (!warehouse) await tx.$executeRaw`SELECT id FROM outlets WHERE id=${outletId} FOR SHARE`;
        const outlet = warehouse
          ? null
          : await tx.outlet.findUnique({ where: { id: outletId }, include: { area: true } });
        if (!warehouse && (!outlet?.active || outlet.closed || !outlet.area.active))
          invalid("Pilih outlet aktif dari Master Outlet.");
        if (outlet) await tx.$executeRaw`SELECT id FROM areas WHERE id=${outlet.areaId} FOR SHARE`;
        const location = warehouse ? get("location") || "GUDANG" : null;
        if (location && location.length > 100) invalid("Lokasi gudang maksimal 100 karakter.");
        let warehouseTimes: { startMinutes: number; endMinutes: number } | null = null;
        if (warehouse) {
          try {
            warehouseTimes = shiftTimes(get("shift"));
          } catch (e) {
            invalid((e as Error).message);
          }
        }
        const placements = await tx.placement.findMany({
          where: { employeeId, startDate: { lte: end }, endDate: { gte: start } },
          orderBy: { startDate: "asc" },
        });
        const defaultRole = warehouse
          ? employee.position.toUpperCase().includes("LEADER")
            ? ("LEADER_SHIFT" as const)
            : ("CREW_GUDANG" as const)
          : isBackupEmployee(employee)
            ? ("BACKUP" as const)
            : ("REGULER" as const);
        const dates = [];
        const holidaySet = new Set(holidays.map((d) => d.getTime()));
        const standbySet = new Set(standbyDates.map((d) => d.getTime()));
        for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
          const covering = placements.filter((p) => p.startDate <= d && p.endDate >= d);
          if (covering.length > 1)
            invalid(
              "Ada penempatan bertumpang tindih. Periksa riwayat penempatan karyawan terlebih dahulu.",
            );
          let placement = covering[0];
          if (placement && isWarehouse(placement.role) !== warehouse)
            invalid(
              "Penempatan tersimpan berbeda jenis pekerjaan dengan biodata. Periksa riwayat penempatan terlebih dahulu.",
            );
          if (placement && warehouse && location !== placement.location)
            invalid(
              "Lokasi gudang berbeda dari penempatan periode ini. Gunakan lokasi yang sudah tersimpan.",
            );
          if (!placement) {
            // Fill only uncovered dates. Existing placements and their home areas remain intact.
            const gapEnd = new Date(end);
            const next = placements.find((p) => p.startDate > d);
            if (next) {
              gapEnd.setTime(next.startDate.getTime());
              gapEnd.setUTCDate(gapEnd.getUTCDate() - 1);
            }
            placement = await tx.placement.create({
              data: {
                employeeId,
                employeeName: employee.employeeCode || employee.fullName,
                startDate: new Date(d),
                endDate: gapEnd,
                role: defaultRole,
                areaId: outlet?.areaId ?? null,
                areaName: outlet?.area.name ?? null,
                areaColor: outlet?.area.color ?? null,
                outletId: defaultRole === "REGULER" ? outlet!.id : null,
                outletName: defaultRole === "REGULER" ? outlet!.name : null,
                location,
                createdById: user.id,
              },
            });
            placements.push(placement);
            placements.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
          }
          const isStandby = explicitStandby
            ? standbySet.has(d.getTime())
            : requestedStatus === "STANBY";
          let off = holidaySet.has(d.getTime());
          let startMinutes: number | null = null,
            endMinutes: number | null = null;
          if (!off && !isStandby) {
            try {
              const daily = warehouse
                ? { ...warehouseTimes!, closed: false }
                : outletHoursForDate(outlet!.operatingHours, d);
              off = daily.closed;
              if (!off) {
                startMinutes = daily.startMinutes;
                endMinutes = daily.endMinutes;
              }
            } catch (e) {
              invalid((e as Error).message);
            }
          }
          const working = !off && !isStandby;
          dates.push({
            employeeId,
            placementId: placement.id,
            date: new Date(d),
            employeeName: employee.employeeCode || employee.fullName,
            role: placement.role,
            areaName: placement.areaName,
            areaColor: placement.areaColor,
            location: placement.location,
            outletId: !off ? (outlet?.id ?? null) : null,
            outletName: !off ? (outlet?.name ?? null) : null,
            outletDailyRate: working ? (outlet?.dailyRate ?? null) : null,
            status: off ? ("LIBUR" as const) : isStandby ? ("STANBY" as const) : ("KERJA" as const),
            shift: warehouse && working ? (get("shift") as WarehouseShift) : null,
            startMinutes,
            endMinutes,
            createdById: user.id,
          });
        }
        await checkPortalLeave(tx, employeeId, dates);
        await tx.schedule.createMany({ data: dates });
      },
      { timeout: 10000 },
    );
  } catch (e) {
    return failure(e);
  }
  revalidatePath("/jadwal");
  revalidatePath("/absensi");
  revalidatePath("/penempatan");
  revalidatePath("/dashboard");
  return { success: "Jadwal harian berhasil dibuat." };
}
export async function createGridSchedule(_: FormState, input: FormData): Promise<FormState> {
  await requireAccess("jadwal", "create");
  const user = await requireAccess("jadwal");
  const employeeId = String(input.get("employeeId") || "");
  const employee = await getPrisma().employee.findUnique({ where: { id: employeeId } });
  if (!employee?.active || employee.isTrainee || employeeGroup(employee) !== "outlet")
    return { error: "Pilih crew outlet yang masih aktif." };
  const regular = !isBackupEmployee(employee);
  let form: FormData;
  try { form = gridScheduleForm(input, regular); }
  catch (e) { return { error: (e as Error).message }; }
  return createOutletScheduleRows(form, user.id, regular);
}

async function createOutletScheduleRows(
  form: FormData,
  userId: string,
  regular: boolean,
): Promise<FormState> {
  const employeeId = String(form.get("employeeId") || "").trim();
  let assignments: {
    outletId: string;
    date: Date;
    status: string;
    holiday: boolean;
    periodEnd?: Date;
  }[];
  try {
    assignments = regular ? parseRegularSchedule(form) : parseBackupSchedule(form);
  } catch (e) {
    return { error: (e as Error).message };
  }
  try {
    await getPrisma().$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT id FROM employees WHERE id=${employeeId} FOR UPDATE`;
        const employee = await tx.employee.findUnique({ where: { id: employeeId } });
        if (
          !employee || !employee.active || employee.isTrainee ||
          employeeGroup(employee) !== "outlet" ||
          (regular ? isBackupEmployee(employee) : !isBackupEmployee(employee))
        )
          invalid(
            regular
              ? "Jadwal periode reguler hanya berlaku untuk crew outlet reguler yang aktif."
              : "Jadwal per outlet dan tanggal hanya berlaku untuk Leader Crew atau Area Supervisor yang aktif.",
          );
        const role = regular ? ("REGULER" as const) : ("BACKUP" as const);
        const gridAreaId = String(form.get("gridAreaId") || "");
        const gridArea = gridAreaId ? await tx.area.findFirst({ where: { id: gridAreaId, active: true } }) : null;
        if (gridAreaId && !gridArea) invalid("Area sudah tidak aktif. Muat ulang jadwal.");
        const leaderArea = leaderHomeAreaName(employee.employeeCode);
        const gridHomeArea = gridArea && leaderArea ? await tx.area.findFirst({ where: { name: leaderArea, active: true } }) : gridArea;
        if (gridArea && leaderArea && assignments.some((a) => a.holiday || a.status === "STANBY") && gridArea.name.trim().toUpperCase() !== leaderArea)
          invalid(`Libur / standby crew ini ditempatkan di ${leaderArea}.`);
        const dates = assignments.map((row) => row.date),
          first = dates[0],
          last = dates[dates.length - 1];
        const paid = await tx.payroll.findMany({
          where: { employeeId, status: "PAID", startDate: { lte: last }, endDate: { gte: first } },
          select: { startDate: true, endDate: true },
        });
        if (paid.some((p) => dates.some((d) => d >= p.startDate && d <= p.endDate)))
          invalid(
            "Tanggal yang dipilih sudah diarsipkan dalam payroll dibayar. Jadwal baru tidak dapat ditambahkan.",
          );
        if (await tx.schedule.findFirst({ where: { employeeId, date: { in: dates } } }))
          invalid(
            "Sudah ada jadwal pada salah satu tanggal yang dipilih. Ubah melalui tombol Edit; jadwal lama tidak ditimpa.",
          );
        const outletIds = [
          ...new Set(assignments.map((row) => row.outletId).filter(Boolean)),
        ].sort();
        for (const id of outletIds)
          await tx.$executeRaw`SELECT id FROM outlets WHERE id=${id} FOR SHARE`;
        const outlets = await tx.outlet.findMany({
          where: { id: { in: outletIds } },
          include: { area: true },
        });
        if (outlets.length !== outletIds.length || outlets.some((o) => !o.active || o.closed))
          invalid("Pilih outlet aktif dari Master Outlet pada setiap baris.");
        if (gridArea && outlets.some((o) => o.areaId !== gridArea.id))
          invalid("Outlet tidak sesuai area tabel. Muat ulang jadwal.");
        const areaIds = [...new Set(outlets.map((o) => o.areaId))].sort();
        for (const id of areaIds)
          await tx.$executeRaw`SELECT id FROM areas WHERE id=${id} FOR SHARE`;
        const activeAreas = await tx.area.count({ where: { id: { in: areaIds }, active: true } });
        if (activeAreas !== areaIds.length) invalid("Area outlet yang dipilih tidak aktif.");
        const placements = await tx.placement.findMany({
          where: { employeeId, startDate: { lte: last }, endDate: { gte: first } },
          orderBy: { startDate: "asc" },
        });
        const schedules: Prisma.ScheduleCreateManyInput[] = [];
        for (const assignment of assignments) {
          const status = assignment.status;
          const outlet = outlets.find((o) => o.id === assignment.outletId);
          const covering = placements.filter(
            (p) => p.startDate <= assignment.date && p.endDate >= assignment.date,
          );
          if (covering.length > 1)
            invalid(
              "Ada penempatan bertumpang tindih pada tanggal jaga. Periksa riwayat penempatan terlebih dahulu.",
            );
          let placement = covering[0];
          if (gridArea && placement?.areaId && (assignment.holiday || status === "STANBY") && !leaderArea && placement.areaId !== gridArea.id)
            invalid(`Crew ini memiliki area asal ${placement.areaName || "lain"}. Isi libur / standby pada area asalnya.`);
          if (placement && placement.role !== role)
            invalid(
              "Jenis penempatan pada tanggal jaga berbeda. Periksa riwayat penempatan karyawan terlebih dahulu.",
            );
          if (regular && !gridArea && outlet && placement?.outletId && placement.outletId !== outlet.id)
            invalid(
              "Outlet pada periode reguler berbeda dari penempatan yang sudah tersimpan. Sesuaikan riwayat penempatan terlebih dahulu; data lama tidak ditimpa.",
            );
          if (!placement) {
            const placementEnd = new Date(regular ? assignment.periodEnd! : assignment.date);
            const next = placements.find((p) => p.startDate > assignment.date);
            if (next && next.startDate <= placementEnd)
              placementEnd.setTime(next.startDate.getTime() - 86400000);
            placement = await tx.placement.create({
              data: {
                employeeId,
                employeeName: employee.employeeCode || employee.fullName,
                role,
                startDate: assignment.date,
                endDate: placementEnd,
                outletId: regular ? (outlet?.id ?? null) : null,
                outletName: regular ? (outlet?.name ?? null) : null,
                areaId: gridHomeArea?.id ?? outlet?.areaId ?? null,
                areaName: gridHomeArea?.name ?? outlet?.area.name ?? null,
                areaColor: gridHomeArea?.color ?? outlet?.area.color ?? null,
                createdById: userId,
              },
            });
            placements.push(placement);
            placements.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
          }
          let off = assignment.holiday,
            startMinutes: number | null = null,
            endMinutes: number | null = null;
          if (!off && isWorkingSchedule(status)) {
            try {
              const daily = outletHoursForDate(outlet!.operatingHours, assignment.date);
              if (gridArea && daily.closed) invalid("Outlet tutup pada tanggal ini. Pilih tanggal lain atau isi crew pada baris Libur.");
              off = daily.closed;
              if (!off) {
                startMinutes = daily.startMinutes;
                endMinutes = daily.endMinutes;
              }
            } catch (e) {
              invalid((e as Error).message);
            }
          }
          const working = !off && isWorkingSchedule(status);
          schedules.push({
            employeeId,
            employeeName: employee.employeeCode || employee.fullName,
            placementId: placement.id,
            date: assignment.date,
            role,
            areaName: placement.areaName || gridHomeArea?.name,
            areaColor: placement.areaColor || gridHomeArea?.color,
            location: placement.location,
            outletId: off ? null : (outlet?.id ?? null),
            outletName: off ? null : (outlet?.name ?? null),
            outletDailyRate: working ? outlet!.dailyRate : null,
            status: off ? "LIBUR" : (status as "KERJA" | "STANBY" | "OPENINGAN"),
            shift: null,
            startMinutes,
            endMinutes,
            createdById: userId,
          });
        }
        await checkPortalLeave(tx, employeeId, schedules);
        await tx.schedule.createMany({ data: schedules });
      },
      { timeout: 20000 },
    );
  } catch (e) {
    return failure(e);
  }
  for (const path of [
    "/jadwal",
    "/absensi",
    "/penempatan",
    "/dashboard",
    "/menu-utama/dashboard",
    "/portal-karyawan",
    "/pos",
  ])
    revalidatePath(path);
  return {
    success: regular
      ? "Jadwal reguler berhasil dibuat sesuai outlet dan periode jaga."
      : "Jadwal leader crew berhasil dibuat sesuai outlet dan tanggal jaga.",
  };
}
export async function updateSchedule(_: FormState, form: FormData): Promise<FormState> {
  await requireAccess("jadwal", "edit");
  const user = await requireAccess("jadwal");
  return updateDailySchedule(form, false, user.id);
}

export async function updateScheduleFromAttendance(_: FormState, form: FormData): Promise<FormState> {
  await requireAccess("absensi", "edit");
  await requireAccess("absensi");
  return updateDailySchedule(form, true);
}

async function updateDailySchedule(form: FormData, fromAttendance = false, updatedById?: string): Promise<FormState> {
  const get = (key: string) => String(form.get(key) || "").trim();
  try {
    await getPrisma().$transaction(
      async (tx) => {
        const initial = await tx.schedule.findUnique({ where: { id: get("id") } });
        if (!initial) invalid("Jadwal tidak ditemukan.");
        const targetId = get("employeeId") || initial.employeeId;
        for (const employeeId of [...new Set([initial.employeeId, targetId])].sort())
          await tx.$executeRaw`SELECT id FROM employees WHERE id=${employeeId} FOR UPDATE`;
        await tx.$executeRaw`SELECT id FROM schedules WHERE id=${get("id")} FOR UPDATE`;
        const record = await tx.schedule.findUnique({
          where: { id: get("id") },
          include: { attendance: true, placement: true },
        });
        if (!record) invalid("Jadwal tidak ditemukan.");
        if (record.employeeId !== initial.employeeId)
          invalid("Crew jadwal sudah berubah. Muat ulang sebelum mengedit.");
        if (fromAttendance && targetId !== record.employeeId)
          invalid("Ganti crew melalui menu Jadwal.");
        if (fromAttendance && !canEditScheduleFromAttendance(record.status))
          invalid("Status jadwal sudah berubah. Tutup popup dan muat ulang rekap absensi.");
        if (
          await tx.payroll.findFirst({
            where: {
              employeeId: record.employeeId,
              status: "PAID",
              startDate: { lte: record.date },
              endDate: { gte: record.date },
            },
          })
        )
          invalid("Jadwal periode ini sudah menjadi arsip payroll dibayar.");
        if (record.updatedAt.toISOString() !== get("version"))
          invalid("Jadwal sudah berubah. Tutup popup dan muat ulang sebelum mengubahnya.");
        const warehouseShiftCorrection = !fromAttendance && isWarehouse(record.role) &&
          targetId === record.employeeId && record.status === "KERJA" && get("status") === "KERJA" && !record.trainingMode;
        const hasCapture = !!(await tx.portalCapture.findFirst({ where: { scheduleId: record.id } }));
        if (hasCapture && !warehouseShiftCorrection)
          invalid("Jadwal sudah memiliki bukti absensi portal dan tidak dapat diubah.");
        if (record.trainingMode) invalid("Ubah jadwal training melalui nama peserta pada Tampilan Tabel.");
        if (record.attendance && !warehouseShiftCorrection)
          invalid(
            "Jadwal sudah memiliki absensi. Perubahan jadwal ditahan agar rekapan kehadiran tetap konsisten.",
          );
        const status = get("status");
        if (!["KERJA", "LIBUR", "STANBY", "OPENINGAN"].includes(status))
          invalid("Status jadwal tidak valid.");
        if (fromAttendance && isWorkingSchedule(record.status) && isWorkingSchedule(status))
          invalid("Pilih Libur atau Standby untuk mengubah status kerja dari Rekap Absen.");
        if (["STANBY", "OPENINGAN"].includes(status) && isWarehouse(record.role))
          invalid("Status Standby dan Openingan berlaku untuk karyawan outlet.");
        if (get("notes").length > 2000) invalid("Catatan maksimal 2000 karakter.");
        const working = isWorkingSchedule(status),
          warehouse = isWarehouse(record.role);
        let startMinutes: number | null = null,
          endMinutes: number | null = null,
          outletId: string | null = null,
          outletName: string | null = null,
          outletDailyRate: number | null = null;
        if (working) {
          try {
            if (warehouse) {
              const times = shiftTimes(get("shift"));
              startMinutes = times.startMinutes;
              endMinutes = times.endMinutes;
            } else {
              const outlet = await tx.outlet.findUnique({
                where: { id: get("outletId") },
                include: { area: true },
              });
              if (!outlet?.active || outlet.closed || !outlet.area.active)
                invalid("Pilih outlet kerja yang aktif.");
              outletId = outlet.id;
              outletName = outlet.name;
              outletDailyRate =
                record.outletId === outlet.id
                  ? (record.outletDailyRate ?? outlet.dailyRate)
                  : outlet.dailyRate;
              if (get("timeMode") === "outlet") {
                const hours = outletHoursForDate(outlet.operatingHours, record.date);
                if (hours.closed)
                  invalid(
                    "Outlet tutup pada hari ini. Pilih LIBUR atau gunakan jam manual untuk jadwal khusus.",
                  );
                startMinutes = hours.startMinutes;
                endMinutes = hours.endMinutes;
              } else {
                startMinutes = parseTime(get("startTime"));
                endMinutes = parseTime(get("endTime"));
              }
            }
            if (startMinutes === endMinutes) invalid("Jam masuk dan pulang tidak boleh sama.");
          } catch (e) {
            invalid((e as Error).message);
          }
        }
        if (status === "STANBY" && get("outletId")) {
          const outlet = await tx.outlet.findUnique({
            where: { id: get("outletId") },
            include: { area: true },
          });
          if (!outlet?.active || outlet.closed || !outlet.area.active)
            invalid("Pilih outlet aktif untuk lokasi Stanby.");
          outletId = outlet.id;
          outletName = outlet.name;
        }
        let reassignment: Prisma.ScheduleUncheckedUpdateInput = {};
        if (targetId !== record.employeeId) {
          if (warehouse || !updatedById) invalid("Pergantian crew hanya tersedia untuk jadwal outlet.");
          const replacement = await tx.employee.findUnique({ where: { id: targetId } });
          if (!replacement || employeeGroup(replacement) !== "outlet")
            invalid("Pilih crew outlet yang masih aktif.");
          if (await tx.schedule.findFirst({ where: { employeeId: targetId, date: record.date } }))
            invalid("Crew pengganti sudah memiliki jadwal pada tanggal ini. Jadwal lain tidak ditimpa.");
          if (await tx.payroll.findFirst({ where: {
            employeeId: { in: [record.employeeId, targetId] }, status: { in: ["DRAFT", "PAID"] },
            startDate: { lte: record.date }, endDate: { gte: record.date },
          } })) invalid("Crew belum dapat diganti karena tanggal ini masuk draft atau payroll dibayar. Selesaikan pembatalan draft terlebih dahulu.");
          if (await tx.saleTransaction.findFirst({ where: { crewId: record.employeeId, date: record.date } }) ||
              await tx.outletOperation.findFirst({ where: { date: record.date, OR: [{ crewId: record.employeeId }, { trainingCrewId: record.employeeId }] } }))
            invalid("Crew belum dapat diganti karena sudah memiliki transaksi atau rekap operasional pada tanggal ini.");
          const role = isBackupEmployee(replacement) ? "BACKUP" as const : "REGULER" as const;
          const covering = await tx.placement.findMany({ where: {
            employeeId: targetId, startDate: { lte: record.date }, endDate: { gte: record.date },
          } });
          if (covering.length > 1) invalid("Penempatan crew pengganti bertumpang tindih. Rapikan penempatannya terlebih dahulu.");
          let placement = covering[0];
          if (placement && placement.role !== role) invalid("Role penempatan crew pengganti tidak sesuai. Periksa penempatannya terlebih dahulu.");
          if (!placement) {
            const leaderArea = leaderHomeAreaName(replacement.employeeCode);
            const outlet = outletId ? await tx.outlet.findUnique({ where: { id: outletId } }) : null;
            const area = leaderArea
              ? await tx.area.findFirst({ where: { name: leaderArea, active: true } })
              : await tx.area.findFirst({ where: { id: get("areaId") || outlet?.areaId || record.placement.areaId || "", active: true } });
            if (!area) invalid("Area asal crew pengganti belum tersedia. Lengkapi penempatannya terlebih dahulu.");
            placement = await tx.placement.create({ data: {
              employeeId: targetId, employeeName: replacement.employeeCode || replacement.fullName,
              role, startDate: record.date, endDate: record.date,
              areaId: area.id, areaName: area.name, areaColor: area.color,
              outletId: role === "REGULER" ? outletId : null,
              outletName: role === "REGULER" ? outletName : null,
              createdById: updatedById,
            } });
          }
          reassignment = {
            employeeId: targetId, employeeName: replacement.employeeCode || replacement.fullName,
            placementId: placement.id, role,
            areaName: placement.areaName, areaColor: placement.areaColor, location: placement.location,
          };
        }
        if (warehouseShiftCorrection && (record.attendance || hasCapture) && record.shift !== get("shift") && updatedById) {
          await tx.securityEvent.create({ data: {
            userId: updatedById, action: "WAREHOUSE_SHIFT_CORRECTION", outcome: "SUCCESS",
            metadata: { scheduleId: record.id, employeeId: record.employeeId, date: record.date.toISOString().slice(0, 10), beforeShift: record.shift, afterShift: get("shift"), attendancePreserved: true },
          } });
        }
        await checkPortalLeave(tx, targetId, [{ date: record.date, status }]);
        const targetCrew = get("employeeId") ? await tx.employee.findUnique({where:{id:get("employeeId")}}) : null;
        if (targetCrew?.isTrainee) invalid("Gunakan pengisian Training untuk peserta training.");
        await tx.schedule.update({
          where: { id: record.id },
          data: {
            ...reassignment,
            status: status as ScheduleStatus,
            outletId,
            outletName,
            outletDailyRate,
            startMinutes,
            endMinutes,
            shift: warehouse && working ? (get("shift") as WarehouseShift) : null,
            notes: get("notes") || null,
          },
        });
      },
      { timeout: 10000 },
    );
  } catch (e) {
    return failure(e);
  }
  refreshScheduleViews();
  return { success: "Jadwal diperbarui." };
}

function refreshSchedulePages() {
  for (const path of [
    "/jadwal",
    "/absensi",
    "/payroll",
    "/penempatan",
    "/menu-utama/dashboard",
    "/portal-karyawan",
    "/pos",
  ])
    revalidatePath(path);
}
export async function deleteSchedule(_: FormState, form: FormData): Promise<FormState> {
  await requireAccess("jadwal", "delete");
  await requireAccess("jadwal");
  const id = String(form.get("id") || ""),
    version = String(form.get("version") || "");
  try {
    await getPrisma().$transaction(
      async (tx) => {
        const initial = await tx.schedule.findUnique({ where: { id } });
        if (!initial) invalid("Jadwal tidak ditemukan atau sudah dihapus.");
        await tx.$executeRaw`SELECT id FROM employees WHERE id=${initial.employeeId} FOR UPDATE`;
        await tx.$executeRaw`SELECT id FROM schedules WHERE id=${id} FOR UPDATE`;
        const record = await tx.schedule.findUnique({
          where: { id },
          include: { attendance: true },
        });
        if (!record) invalid("Jadwal tidak ditemukan atau sudah dihapus.");
        if (record.updatedAt.toISOString() !== version)
          invalid("Jadwal sudah berubah. Tutup popup dan muat ulang sebelum menghapusnya.");
        if (
          await tx.payroll.findFirst({
            where: {
              employeeId: record.employeeId,
              status: "PAID",
              startDate: { lte: record.date },
              endDate: { gte: record.date },
            },
          })
        )
          invalid("Jadwal sudah masuk payroll dibayar dan tidak dapat dihapus.");
        if (record.attendance || (await tx.portalCapture.findFirst({ where: { scheduleId: id } })))
          invalid(
            "Jadwal sudah memiliki absensi atau bukti absensi portal dan tidak dapat dihapus.",
          );
        if (
          await tx.saleTransaction.findFirst({
            where: { crewId: record.employeeId, date: record.date },
          })
        )
          invalid("Jadwal sudah memiliki transaksi penjualan dan tidak dapat dihapus.");
        await tx.schedule.delete({ where: { id } });
      },
      { timeout: 10000 },
    );
  } catch (e) {
    return failure(e);
  }
  refreshSchedulePages();
  return { success: "Jadwal berhasil dihapus." };
}

export async function updateScheduleOutlet(_: FormState, form: FormData): Promise<FormState> {
  await requireAccess("jadwal", "edit");
  await requireAccess("jadwal");
  try {
    await saveScheduleOutlet(getPrisma(), form);
  } catch (error) {
    return {
      error:
        error instanceof ScheduleOutletError
          ? error.message
          : "Outlet belum tersimpan. Periksa koneksi lalu coba kembali.",
    };
  }
  refreshScheduleViews();
  return { success: "Outlet diperbarui di jadwal dan rekap absensi." };
}
