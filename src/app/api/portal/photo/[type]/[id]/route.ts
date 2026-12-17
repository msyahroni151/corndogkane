import { legacyAttendanceDisplay, isLegacyAttendancePhoto } from "@/lib/legacy-attendance-photo";
import { openPrivate } from "@/lib/private-data";
import { currentUser } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ type: string; id: string }> },
) {
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  const { type, id } = await params;
  const reviewer = user.permissions.includes("portal-review") || (type !== "face" && user.permissions.includes("absensi"));
  if (
    !/^[A-Za-z0-9_-]{1,100}$/.test(id) ||
    !["face", "selfie", "cart"].includes(type) ||
    (!reviewer && (!user.permissions.includes("portal-karyawan") || !user.employeeId))
  )
    return new Response(null, { status: 404 });
  if (type === "face" && !reviewer && id !== user.employeeId)
    return new Response(null, { status: 404 });
  const db = getPrisma();
  const record =
    type === "face"
      ? await db.portalFace.findUnique({
          where: { employeeId: id },
          select: { employeeId: true, photo: true },
        })
      : await db.portalCapture.findFirst({
          where: { id, ...(reviewer ? {} : { employeeId: user.employeeId! }) },
          select: { id: true, employeeId: true, facePhoto: true, cartPhoto: true, method: true, capturedAt: true, kind: true, latitude: true, longitude: true, locationAccuracy: true,
            employee: { select: { employeeCode: true, fullName: true } },
            schedule: { select: { outletName: true, location: true } },
          },
        });
  if (!record) return new Response(null, { status: 404 });
  const bytes =
    "photo" in record ? record.photo : type === "cart" ? record.cartPhoto : record.facePhoto;
  if (!bytes) return new Response(null, { status: 404 });
  const original = openPrivate(bytes, "portal-photo", true);
  let display = original;
  if (type === "cart" && !("photo" in record) && !new URL(req.url).searchParams.has("original") && isLegacyAttendancePhoto(record)) {
    try { display = await legacyAttendanceDisplay(original, record); }
    catch { /* The original evidence remains available even if rendering fails. */ }
  }
  return new Response(new Uint8Array(display), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
