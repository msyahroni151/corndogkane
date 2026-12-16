import { PortalInputError } from "@/lib/portal-input-error";

export function choosesAttendanceOutlet(position: string) {
  return ["LEADER AREA", "LEADER CREW", "CREW BACKUP"].includes(position.trim().toUpperCase());
}

export function usesPhotoAttendance(position: string) {
  return ["CREW OUTLET", "CREW GUDANG", "LEADER CREW", "LEADER AREA", "LEADER GUDANG", "CREW BACKUP"].includes(position.trim().toUpperCase());
}

export function attendanceLocation(value: unknown) {
  if (!value || typeof value !== "object") throw new PortalInputError("Aktifkan lokasi GPS sebelum mengambil foto.");
  const { latitude, longitude, accuracy } = value as Record<string, unknown>;
  if (typeof latitude !== "number" || !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      typeof longitude !== "number" || !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
      typeof accuracy !== "number" || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100000) {
    throw new PortalInputError("Lokasi GPS tidak valid. Aktifkan lokasi lalu coba kembali.");
  }
  return { latitude, longitude, locationAccuracy: accuracy };
}
