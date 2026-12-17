import "server-only";
import { createHash } from "node:crypto";
import { attendanceAddress } from "@/lib/attendance-address";
import { renderAttendancePhoto } from "@/lib/attendance-photo";

// First release of the new watermark. Existing post-release photos are already stamped.
const NEW_WATERMARK_RELEASE = new Date("2026-12-17T13:38:47.324Z");
type Capture = { id: string; method: string; capturedAt: Date; kind: string; latitude: number | null; longitude: number | null; locationAccuracy: number | null; employee: { employeeCode: string | null; fullName: string }; schedule: { outletName: string | null; location: string | null } };
const cache = new Map<string, Buffer>();
let cacheBytes = 0;
export function isLegacyAttendancePhoto(capture: Pick<Capture, "method" | "capturedAt" | "latitude" | "longitude">) {
  return capture.method === "PHOTO" && capture.capturedAt < NEW_WATERMARK_RELEASE &&
    capture.latitude !== null && Number.isFinite(capture.latitude) && Math.abs(capture.latitude) <= 90 &&
    capture.longitude !== null && Number.isFinite(capture.longitude) && Math.abs(capture.longitude) <= 180;
}
export async function legacyAttendanceDisplay(original: Buffer, capture: Capture) {
  if (!isLegacyAttendancePhoto(capture)) return original;
  const name = capture.employee.employeeCode || capture.employee.fullName;
  const outlet = capture.schedule.outletName || capture.schedule.location || "Gudang";
  const key = createHash("sha256").update(original).update(JSON.stringify([capture.id, capture.capturedAt, capture.kind, capture.latitude, capture.longitude, capture.locationAccuracy, name, outlet])).digest("hex");
  const cached = cache.get(key);
  if (cached) return cached;
  const address = await attendanceAddress(capture.latitude!, capture.longitude!);
  const result = await renderAttendancePhoto(original, capture.capturedAt, name, outlet, capture.kind, { latitude: capture.latitude!, longitude: capture.longitude!, locationAccuracy: capture.locationAccuracy }, address, true);
  // Retry a failed address lookup on the next view instead of permanently archiving a failure.
  if (address !== "Alamat belum tersedia") {
    while (cacheBytes + result.length > 16 * 1024 * 1024 && cache.size) {
      const first = cache.keys().next().value!;
      cacheBytes -= cache.get(first)!.length;
      cache.delete(first);
    }
    if (result.length <= 16 * 1024 * 1024) { cache.set(key, result); cacheBytes += result.length; }
  }
  return result;
}
