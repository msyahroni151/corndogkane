export type NotificationViewer = { roleSystemKey?: string | null; roleName: string; permissions: readonly string[] };
export function requestNotificationScope(user: NotificationViewer) {
  const name = user.roleName.trim().replace(/\s+/g, " ").toUpperCase();
  const admin = user.roleSystemKey === "OWNER" || ["SUPERADMIN", "ADMINISTRATOR"].includes(name.replace(/\s/g, ""));
  const hr = user.roleSystemKey === "HR" || /^(HR(?:\b| &)|HUMAN RESOURCE)/.test(name);
  const night = name === "ADMIN OPERASIONAL MALAM";
  return {
    loans: (admin || hr) && user.permissions.includes("kasbon"),
    bonuses: (admin || hr) && user.permissions.includes("bonus"),
    returns: (admin || night) && user.permissions.includes("retur-pembeli"),
  };
}
