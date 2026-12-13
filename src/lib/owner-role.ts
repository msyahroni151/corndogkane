/** Superadmin is an Owner-equivalent role, including legacy custom roles without a system key. */
export function isOwnerRole(role: { systemKey?: string | null; name?: string | null } | null | undefined) {
  return !!role && (role.systemKey === "OWNER" || role.systemKey === "SUPERADMIN" || role.name?.trim().replace(/\s+/g, "").toUpperCase() === "SUPERADMIN");
}
