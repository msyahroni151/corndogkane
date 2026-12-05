export const cashierCaptureSelect = { where: { kind: "IN", method: "PHOTO", status: "PENDING" }, select: { kind: true, method: true, status: true, scheduleVersion: true } } as const;
export function hasCashierCheckIn(attendance: { status: string; checkInMinutes: number | null } | null | undefined, captures: readonly { kind: string; method: string; status: string; scheduleVersion: string }[] = [], scheduleVersion?: Date) {
  return (!!attendance && ["HADIR", "SETENGAH_HARI"].includes(attendance.status) && attendance.checkInMinutes !== null) || (!attendance && captures.some(c => c.kind === "IN" && c.method === "PHOTO" && c.status === "PENDING" && c.scheduleVersion === scheduleVersion?.toISOString()));
}
