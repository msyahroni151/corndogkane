import { currentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getPrisma } from "@/lib/db";
import { openPrivate } from "@/lib/private-data";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  if (!hasPermission(user, "pos")) return new Response(null, { status: 403 });
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return new Response(null, { status: 404 });
  const record = await getPrisma().posExpense.findFirst({ where: { id, ...(!hasPermission(user, "monitoring-outlet") ? { OR: [
    { createdById: user.id },
    { operation: { OR: [{ crewId: user.employeeId || "NONE" }, { trainingCrewId: user.employeeId || "NONE" }, { sales: { some: { source: "POS", createdById: user.id } } }] } },
  ] } : {}) }, select: { photo: true } });
  if (!record?.photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(openPrivate(record.photo, "pos-expense-photo")), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" } });
}
