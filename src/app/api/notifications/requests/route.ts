import { currentUser } from "@/lib/auth";
import { loadRequestNotifications } from "@/lib/request-notifications";
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Silakan masuk kembali." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  return Response.json(await loadRequestNotifications(user), { headers: { "Cache-Control": "private, no-store" } });
}
