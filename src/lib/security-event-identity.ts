type EventIdentity = {
  action: string;
  metadata: unknown;
  user: { name: string; email: string } | null;
};
export function securityEventIdentity(event: EventIdentity) {
  const metadata = event.metadata && typeof event.metadata === "object" && !Array.isArray(event.metadata)
    ? event.metadata as Record<string, unknown> : {};
  const value = (key: string, max: number) => typeof metadata[key] === "string"
    ? (metadata[key] as string).trim().slice(0, max) : "";
  if (event.action === "LOGIN_FAILED") {
    const email = value("attemptedEmail", 254) || event.user?.email || "";
    return {
      name: value("attemptedName", 150) || event.user?.name || (email ? "Email tidak ditemukan dalam data akun" : "Identitas belum tercatat"),
      email,
    };
  }
  return { name: event.user?.name || "—", email: event.user?.email || "" };
}
