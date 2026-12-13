export function canPreviewEmployeePortal(user: { email: string; roleSystemKey: string | null }) {
  return user.roleSystemKey === "OWNER" || user.email.trim().toLowerCase() === "msyahroni151@gmail.com";
}
