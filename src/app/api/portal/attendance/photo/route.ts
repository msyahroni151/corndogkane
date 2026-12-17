import { attendanceAddress } from "@/lib/attendance-address";
import { prepareLateEvidence } from "@/lib/late-evidence";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { hasAction } from "@/lib/permission-actions";
import { getPrisma } from "@/lib/db";
import { boundedJsonText, RequestBodyError } from "@/lib/request-body";
import { sameOrigin } from "@/lib/request-origin";
import { PortalInputError } from "@/lib/portal-input-error";
import { usesPhotoAttendance, attendanceLocation, choosesAttendanceOutlet } from "@/lib/photo-attendance";
import { lockLeaderAttendanceOutlets, selectLeaderAttendanceOutlet } from "@/lib/leader-attendance-outlet";
import { stampAttendancePhoto } from "@/lib/attendance-photo";
import { portalMinutes, portalWindow } from "@/lib/employee-portal";
import { refreshScheduleViews } from "@/lib/schedule-revalidation";

export const runtime = "nodejs";
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user || !user.permissions.includes("portal-karyawan")) return NextResponse.json({ error: "Masuk kembali dengan akun karyawan." }, { status: 401 });
  if (!hasAction(user, "portal-karyawan", "create") || !sameOrigin(req)) return NextResponse.json({ error: "Permintaan absensi tidak diizinkan." }, { status: 403 });
  try {
    const body = JSON.parse(await boundedJsonText(req, 3200000));
    if (!body || !["IN", "OUT"].includes(body.kind) || typeof body.scheduleId !== "string" || typeof body.requestKey !== "string" || !/^[a-f0-9-]{36}$/i.test(body.requestKey)) throw new PortalInputError("Pilih jadwal dan jenis absensi yang valid.");
    const gps = attendanceLocation(body.location), db = getPrisma();
    if (body.notes != null && (typeof body.notes !== "string" || body.notes.trim().length > 1000)) throw new PortalInputError("Catatan maksimal 1000 karakter.");
    const evidence = body.kind === "IN" ? await prepareLateEvidence(body.lateEvidence) : {};
    const submissionNotes = typeof body.notes === "string" ? body.notes.trim() || null : null;
    // Resolve location before taking payroll/attendance locks. Preserve server arrival time.
    const submittedAt = new Date();
    const ownsSchedule = user.employeeId && await db.schedule.findFirst({ where: { id: body.scheduleId, employeeId: user.employeeId }, select: { id: true } });
    if (!ownsSchedule) throw new PortalInputError("Jadwal tidak tersedia untuk akun Anda.");
    const address = await attendanceAddress(gps.latitude, gps.longitude);
    const result = await db.$transaction(async tx => {
      const account = await tx.user.findUnique({ where: { id: user.id }, select: { employeeId: true, employee: { select: { position: true } } } });
      if (!account?.employeeId) throw new PortalInputError("Akun belum terhubung ke karyawan.");
      const leaderSelection = body.kind === "IN" && choosesAttendanceOutlet(account.employee?.position || "")
        ? await lockLeaderAttendanceOutlets(tx, account.employeeId, body.scheduleId, body.outletId)
        : null;
      await tx.$executeRaw`SELECT id FROM employees WHERE id=${account.employeeId} FOR UPDATE`;
      const employee = await tx.employee.findUnique({ where: { id: account.employeeId } });
      if (!employee?.active || employee.activityStatus === "BLACKLIST" || !usesPhotoAttendance(employee.position)) throw new PortalInputError("Absensi foto khusus crew outlet, crew gudang, dan leader yang aktif.");
      if (!!leaderSelection !== (body.kind === "IN" && choosesAttendanceOutlet(employee.position)))
        throw new PortalInputError("Data jabatan sudah berubah. Muat ulang sebelum absen.");
      const previous = await tx.portalCapture.findUnique({ where: { challengeId: "photo_" + body.requestKey } });
      if (previous) {
        if (previous.employeeId !== employee.id || previous.scheduleId !== body.scheduleId || previous.kind !== body.kind) throw new PortalInputError("Permintaan absensi sudah digunakan.");
        if (leaderSelection && (await tx.schedule.findUnique({ where: { id: previous.scheduleId }, select: { outletId: true } }))?.outletId !== leaderSelection.outletId)
          throw new PortalInputError("Permintaan absensi sudah digunakan untuk outlet lain.");
        return { success: "Absensi sudah tercatat.", captureId: previous.id };
      }
      await tx.$executeRaw`SELECT id FROM schedules WHERE id=${body.scheduleId} FOR UPDATE`;
      let s = await tx.schedule.findFirst({ where: { id: body.scheduleId, employeeId: employee.id }, include: { attendance: true } });
      if (!s) throw new PortalInputError("Jadwal tidak tersedia untuk akun Anda.");
      if (leaderSelection) s = await selectLeaderAttendanceOutlet(tx, s, leaderSelection);
      const capturedAt = submittedAt;
      portalWindow(s, body.kind, capturedAt);
      if (await tx.payroll.findFirst({ where: { employeeId: employee.id, status: "PAID", startDate: { lte: s.date }, endDate: { gte: s.date } } })) throw new PortalInputError("Periode absensi sudah ditutup payroll.");
      if (await tx.portalCapture.findFirst({ where: { scheduleId: s.id, kind: body.kind, status: { in: ["PENDING", "APPROVED"] } } })) throw new PortalInputError("Absensi ini sudah tercatat atau masih menunggu pemeriksaan bukti sebelumnya.");
      if (body.kind === "IN" && s.attendance) throw new PortalInputError("Jam masuk sudah tercatat. Hubungi HR jika perlu koreksi.");
      const pendingIn = body.kind === "OUT" ? await tx.portalCapture.findFirst({ where: { scheduleId: s.id, employeeId: employee.id, kind: "IN", method: "PHOTO", status: "PENDING", scheduleVersion: s.updatedAt.toISOString() }, orderBy: { capturedAt: "desc" } }) : null;
      if (body.kind === "OUT" && ((!s.attendance && !pendingIn) || (s.attendance && (s.attendance.checkInMinutes === null || s.attendance.checkOutMinutes !== null)))) throw new PortalInputError("Catat masuk terlebih dahulu dan pastikan belum absen pulang.");
      const time = portalMinutes(capturedAt, s.date);
      const inTime = s.attendance?.checkInMinutes != null ? { minutes: s.attendance.checkInMinutes, next: s.attendance.checkInNextDay } : pendingIn ? portalMinutes(pendingIn.capturedAt, s.date) : null;
      if (body.kind === "OUT" && inTime && time.minutes + (time.next ? 1440 : 0) <= inTime.minutes + (inTime.next ? 1440 : 0)) throw new PortalInputError("Jam pulang harus setelah jam masuk.");
      const photo = await stampAttendancePhoto(body.photo, capturedAt, employee.employeeCode || employee.fullName, s.outletName || s.location || "Gudang", body.kind, gps, address);
      const late = body.kind === "IN" && s.startMinutes !== null && time.minutes + (time.next ? 1440 : 0) > s.startMinutes;
      const capture = await tx.portalCapture.create({ data: {
        challengeId: "photo_" + body.requestKey, employeeId: employee.id, scheduleId: s.id, kind: body.kind,
        scheduleVersion: s.updatedAt.toISOString(), attendanceVersion: s.attendance?.updatedAt.toISOString() || "",
        cartPhoto: photo, capturedAt, method: "PHOTO", ...gps, status: late ? "PENDING" : "APPROVED", reviewPurpose: late ? "LATENESS" : "RECORD", submissionNotes, ...evidence,
      } });
      if (body.kind === "IN") await tx.attendance.create({ data: { scheduleId: s.id, status: "HADIR", checkInMinutes: time.minutes, checkInNextDay: time.next, updatedById: user.id, notes: "Absen foto; bukti " + capture.id } });
      else if (s.attendance) await tx.attendance.update({ where: { scheduleId: s.id }, data: { checkOutMinutes: time.minutes, checkOutNextDay: time.next, updatedById: user.id } });
      else if (pendingIn) {
        // Preserve an earlier pending check-in when an employee clocks out during the transition.
        const entered = portalMinutes(pendingIn.capturedAt, s.date);
        await tx.attendance.create({ data: { scheduleId: s.id, status: "HADIR", checkInMinutes: entered.minutes, checkInNextDay: entered.next, checkOutMinutes: time.minutes, checkOutNextDay: time.next, updatedById: user.id } });
      }
      return { success: `Absen ${body.kind === "IN" ? "masuk" : "pulang"} tercatat.${late ? " Alasan telat menunggu keputusan HR; kehadiran tetap dihitung." : ""}`, captureId: capture.id };
    }, { timeout: 20000 });
    refreshScheduleViews();
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof RequestBodyError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: e instanceof PortalInputError ? e.message : "Absensi belum tersimpan. Ambil ulang foto dan coba kembali." }, { status: e instanceof PortalInputError || e instanceof SyntaxError ? 400 : 500 });
  }
}
