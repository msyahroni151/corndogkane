import { currentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getPrisma } from "@/lib/db";

export async function GET(_request: Request, context: { params: Promise<{ outletId: string }> }) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401, headers });
  if (!(["master-outlet", "pos", "template-struk"] as const).some(key => hasPermission(user, key))) return new Response(null, { status: 403, headers });
  const { outletId } = await context.params;
  const record = await getPrisma().outletQris.findUnique({ where: { outletId }, select: { image: true } });
  if (!record) return new Response(null, { status: 404, headers });
  return new Response(new Uint8Array(record.image), { headers: { ...headers, "Content-Type": "image/png", "Content-Disposition": "inline; filename=outlet-qris.png" } });
}
