export type LatenessReview = { id: string; status: string; decisionNotes: string | null; reviewPurpose?: string };
/** Metadata only: never load evidence bytes into payroll sources. */
export const latenessReviewsSelect = {
  where: { reviewPurpose: { in: ["LATENESS", "CORRECTION"] }, kind: "IN" },
  select: { id: true, status: true, decisionNotes: true, reviewPurpose: true },
  orderBy: { capturedAt: "asc" as const },
};
export function captureStatus(c: { reviewPurpose: string; status: string }) {
  if (c.reviewPurpose === "CORRECTION") return "Disetujui HR · Jam dikoreksi";
  if (c.reviewPurpose === "RECORD") return "Tercatat";
  if (c.reviewPurpose === "LATENESS") return c.status === "APPROVED" ? "Alasan telat disetujui" : c.status === "REJECTED" ? "Alasan telat tidak disetujui" : "Menunggu keputusan alasan telat";
  return c.status === "APPROVED" ? "Disetujui" : c.status === "REJECTED" ? "Tidak disetujui" : "Menunggu persetujuan";
}
export function latenessReference(reviews?: LatenessReview[], waiver?: string | null) {
  const decisions = reviews?.map(c => `${c.reviewPurpose === "CORRECTION" ? "Koreksi absensi disetujui HR" : c.status === "APPROVED" ? "Alasan telat disetujui" : c.status === "REJECTED" ? "Alasan telat tidak disetujui" : "Menunggu keputusan alasan telat"}${c.decisionNotes ? ": " + c.decisionNotes : ""}`) || [];
  if (waiver) decisions.push("Pembebasan denda HR: " + waiver);
  return decisions.join("\n") || undefined;
}
