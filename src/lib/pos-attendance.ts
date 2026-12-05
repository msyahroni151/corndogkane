export function hasCashierCheckIn(attendance: { status: string; checkInMinutes: number | null } | null | undefined) {
  return !!attendance && ["HADIR", "SETENGAH_HARI"].includes(attendance.status) && attendance.checkInMinutes !== null;
}
