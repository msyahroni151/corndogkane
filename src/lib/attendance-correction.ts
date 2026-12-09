import type { Prisma } from "@/generated/prisma/client";
import { timeLabel } from "@/lib/schedules";

type CorrectedAttendance = {
  status: string; checkInMinutes: number | null; checkInNextDay: boolean;
  checkOutMinutes: number | null; checkOutNextDay: boolean;
  lateFineWaiver: string | null;
};
/** A saved HR correction verifies the rekap time, never rewrites the original photo or GPS. */
export async function approveCorrectedAttendance(
  tx: Prisma.TransactionClient,
  scheduleId: string,
  employeeId: string,
  attendance: CorrectedAttendance,
  reviewerId: string,
) {
  if (!["HADIR", "SETENGAH_HARI"].includes(attendance.status) || attendance.checkInMinutes === null) return;
  const captures = await tx.portalCapture.findMany({
    where: { scheduleId, employeeId, method: "PHOTO" },
    select: { id: true, kind: true, capturedAt: true, decisionNotes: true },
    orderBy: [{ capturedAt: "desc" }, { id: "desc" }],
  });
  const reviewedAt = new Date();
  for (const kind of ["IN", "OUT"]) {
    const minutes = kind === "IN" ? attendance.checkInMinutes : attendance.checkOutMinutes;
    if (minutes === null) continue;
    // Older rejected attempts remain historical evidence, not newly approved attendance.
    const capture = captures.find(c => c.kind === kind);
    if (!capture) continue;
    const nextDay = kind === "IN" ? attendance.checkInNextDay : attendance.checkOutNextDay;
    const note = `Koreksi absensi HR: jam ${kind === "IN" ? "masuk" : "pulang"} diverifikasi ${timeLabel(minutes)}${nextDay ? " (hari berikutnya)" : ""}. Waktu foto asli ${capture.capturedAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", hour12: false })} WIB tetap tersimpan. Denda mengikuti rekap absensi${attendance.lateFineWaiver ? "; pembebasan denda mengikuti catatan HR" : ""}.`;
    // Preserve a previous decision reason; avoid repeating the same audit note on resave.
    const previous = capture.decisionNotes?.split("\nKoreksi absensi HR:")[0];
    const decisionNotes = previous && !previous.startsWith("Koreksi absensi HR:") ? previous.slice(0, 600) + "\n" + note : note;
    await tx.portalCapture.update({ where: { id: capture.id }, data: {
      status: "APPROVED", reviewPurpose: "CORRECTION", reviewedById: reviewerId, reviewedAt,
      decisionNotes: decisionNotes.slice(0,1000),
    } });
  }
}
