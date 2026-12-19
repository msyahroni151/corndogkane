import "server-only";
import { getPrisma } from "@/lib/db";
import { requestNotificationScope, type NotificationViewer } from "@/lib/request-notification-policy";
export async function loadRequestNotifications(user: NotificationViewer) {
  const scope = requestNotificationScope(user), db = getPrisma();
  const [loans, bonuses, returns] = await Promise.all([
    scope.loans ? db.moneyEntry.count({ where: { status: "PENDING", kind: "LOAN" } }) : 0,
    scope.bonuses ? db.moneyEntry.count({ where: { status: "PENDING", kind: "BONUS_WITHDRAWAL" } }) : 0,
    scope.returns ? db.saleReturn.count({ where: { status: "PENDING" } }) : 0,
  ]);
  return { enabled: Object.values(scope).some(Boolean), items: [
    ...(scope.loans ? [{ key: "loans", label: "Pengajuan kasbon", count: loans, href: "/kasbon?status=PENDING" }] : []),
    ...(scope.bonuses ? [{ key: "bonuses", label: "Pengambilan bonus", count: bonuses, href: "/bonus?status=PENDING" }] : []),
    ...(scope.returns ? [{ key: "returns", label: "Pengajuan retur", count: returns, href: "/retur-pembeli?status=PENDING" }] : []),
  ] };
}
