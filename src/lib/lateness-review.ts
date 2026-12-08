export type LatenessReview = { id: string; status: string; decisionNotes: string | null };
/** Metadata only: never load evidence bytes into payroll sources. */
export const latenessReviewsSelect = {
  where: { reviewPurpose: "LATENESS", kind: "IN" },
  select: { id: true, status: true, decisionNotes: true },
  orderBy: { capturedAt: "asc" as const },
};
export function captureStatus(c: { reviewPurpose: string; status: string }) {
  if (c.reviewPurpose === "RECORD") return "Tercatat";
  if (c.reviewPurpose === "LATENESS") return c.status === "APPROVED" ? "Alasan telat disetujui · Denda dibebaskan" : c.status === "REJECTED" ? "Alasan telat ditolak · Denda berlaku" : "Alasan telat menunggu HR · Denda sementara berlaku";
  return c.status === "APPROVED" ? "Disetujui" : c.status === "REJECTED" ? "Tidak disetujui" : "Menunggu persetujuan";
}
export function latenessReference(reviews?: LatenessReview[]) {
  return reviews?.map(c => `${c.status === "APPROVED" ? "Alasan telat disetujui; denda dibebaskan" : c.status === "REJECTED" ? "Alasan telat ditolak; denda berlaku" : "Menunggu keputusan alasan telat"}${c.decisionNotes ? ": " + c.decisionNotes : ""}`).join("\n") || undefined;
}
