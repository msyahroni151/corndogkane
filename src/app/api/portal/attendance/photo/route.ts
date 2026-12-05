import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { hasAction } from "@/lib/permission-actions";
import { getPrisma } from "@/lib/db";
import { boundedJsonText, RequestBodyError } from "@/lib/request-body";
import { sameOrigin } from "@/lib/request-origin";
import { PortalInputError } from "@/lib/portal-input-error";
import { usesPhotoAttendance, attendanceLocation } from "@/lib/photo-attendance";
import { stampAttendancePhoto } from "@/lib/attendance-photo";
import { portalMinutes, portalWindow } from "@/lib/employee-portal";
import { refreshScheduleViews } from "@/lib/schedule-revalidation";

export const runtime = "nodejs";
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user || !user.permissions.includes("portal-karyawan")) return NextResponse.json({ error: "Masuk kembali dengan akun karyawan." }, { status: 401 });
  if (!hasAction(user, "portal-karyawan", "create") || !sameOrigin(req)) return NextResponse.json({ error: "Permintaan absensi tidak diizinkan." }, { status: 403 });
  try {
    const body = JSON.parse(await boundedJsonText(req, 350000));
    if (!body || !["IN", "OUT"].includes(body.kind) || typeof body.scheduleId !== "string" || typeof body.requestKey !== "string" || !/^[a-f0-9-]{36}$/i.test(body.requestKey)) throw new PortalInputError("Pilih jadwal dan jenis absensi yang valid.");
    const gps = attendanceLocation(body.location), db = getPrisma();
    if (body.notes != null && (typeof body.notes !== "string" || body.notes.trim().length > 1000)) throw new PortalInputError("Catatan maksimal 1000 karakter.");
    const submissionNotes = typeof body.notes === "string" ? body.notes.trim() || null : null;
    const result = await db.$transaction(async tx => {
      const account = await tx.user.findUnique({ where: { id: user.id }, select: { employeeId: true } });
      if (!account?.employeeId) throw new PortalInputError("Akun belum terhubung ke karyawan.");
      await tx.$executeRaw`SELECT id FROM employees WHERE id=${account.employeeId} FOR UPDATE`;
      const employee = await tx.employee.findUnique({ where: { id: account.employeeId } });
      if (!employee?.active || employee.activityStatus === "BLACKLIST" || !usesPhotoAttendance(employee.position)) throw new PortalInputError("Absensi foto khusus crew outlet, crew gudang, dan leader yang aktif.");
      const previous = await tx.portalCapture.findUnique({ where: { challengeId: "photo_" + body.requestKey } });
      if (previous) {
        if (previous.employeeId !== employee.id || previous.scheduleId !== body.scheduleId || previous.kind !== body.kind) throw new PortalInputError("Permintaan absensi sudah digunakan.");
        return { success: "Absensi sudah tercatat.", captureId: previous.id };
      }
      await tx.$executeRaw`SELECT id FROM schedules WHERE id=${body.scheduleId} FOR UPDATE`;
      const s = await tx.schedule.findFirst({ where: { id: body.scheduleId, employeeId: employee.id }, include: { attendance: true } });
      if (!s) throw new PortalInputError("Jadwal tidak tersedia untuk akun Anda.");
      const capturedAt = new Date();
      portalWindow(s, body.kind, capturedAt);
      if (await tx.payroll.findFirst({ where: { employeeId: employee.id, status: "PAID", startDate: { lte: s.date }, endDate: { gte: s.date } } })) throw new PortalInputError("Periode absensi sudah ditutup payroll.");
      if (await tx.portalCapture.findFirst({ where: { scheduleId: s.id, kind: body.kind, status: { in: ["PENDING", "APPROVED"] } } })) throw new PortalInputError("Absensi ini sudah tercatat atau masih menunggu pemeriksaan bukti sebelumnya.");
      if (body.kind === "IN" && s.attendance) throw new PortalInputError("Jam masuk sudah tercatat. Hubungi HR jika perlu koreksi.");
      const pendingIn = body.kind === "OUT" ? await tx.portalCapture.findFirst({ where: { scheduleId: s.id, employeeId: employee.id, kind: "IN", method: "PHOTO", status: "PENDING", scheduleVersion: s.updatedAt.toISOString() }, orderBy: { capturedAt: "desc" } }) : null;
      if (body.kind === "OUT" && ((!s.attendance && !pendingIn) || (s.attendance && (s.attendance.checkInMinutes === null || s.attendance.checkOutMinutes !== null)))) throw new PortalInputError("Catat masuk terlebih dahulu dan pastikan belum absen pulang.");
      const time = portalMinutes(capturedAt, s.date);
      const inTime = s.attendance?.checkInMinutes != null ? { minutes: s.attendance.checkInMinutes, next: s.attendance.checkInNextDay } : pendingIn ? portalMinutes(pendingIn.capturedAt, s.date) : null;
      if (body.kind === "OUT" && inTime && time.minutes + (time.next ? 1440 : 0) <= inTime.minutes + (inTime.next ? 1440 : 0)) throw new PortalInputError("Jam pulang harus setelah jam masuk.");
      const photo = await stampAttendancePhoto(body.photo, capturedAt, employee.employeeCode || employee.fullName, s.outletName || s.location || "Gudang", body.kind, gps);
      const capture = await tx.portalCapture.create({ data: {
        challengeId: "photo_" + body.requestKey, employeeId: employee.id, scheduleId: s.id, kind: body.kind,
        scheduleVersion: s.updatedAt.toISOString(), attendanceVersion: s.attendance?.updatedAt.toISOString() || "",
        cartPhoto: photo, capturedAt, method: "PHOTO", ...gps, status: "PENDING", submissionNotes,
      } });
      return { success: `Absen ${body.kind === "IN" ? "masuk" : "pulang"} berhasil dikirim. Menunggu persetujuan HR.`, captureId: capture.id };
    }, { timeout: 20000 });
    refreshScheduleViews();
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof RequestBodyError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: e instanceof PortalInputError ? e.message : "Absensi belum tersimpan. Ambil ulang foto dan coba kembali." }, { status: e instanceof PortalInputError || e instanceof SyntaxError ? 400 : 500 });
  }
}
