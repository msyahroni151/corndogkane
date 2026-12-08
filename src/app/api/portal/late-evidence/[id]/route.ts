import { currentUser } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { openPrivate } from "@/lib/private-data";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  const { id } = await params;
  const reviewer = user.permissions.includes("absensi") || user.permissions.includes("portal-review");
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id) || (!reviewer && (!user.permissions.includes("portal-karyawan") || !user.employeeId))) return new Response(null, { status: 404 });
  const row = await getPrisma().portalCapture.findFirst({ where: { id, ...(reviewer ? {} : { employeeId: user.employeeId! }) }, select: { lateEvidence: true, lateEvidenceMime: true, lateEvidenceName: true } });
  if (!row?.lateEvidence) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(openPrivate(row.lateEvidence, "late-evidence")), { headers: {
    "Content-Type": row.lateEvidenceMime || "application/octet-stream",
    "Content-Disposition": `attachment; filename="${(row.lateEvidenceName || "bukti-telat").replace(/[^a-zA-Z0-9 ._-]/g,"_")}"`,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
  } });
}
