import { hasAction } from "@/lib/permission-actions";

export function canReviewAttendance(user: Parameters<typeof hasAction>[0]) {
  return hasAction(user, "absensi", "approve") || hasAction(user, "portal-review", "approve");
}
