import { currentUser } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { hasAction } from "@/lib/permission-actions";
import { hasPermission } from "@/lib/permissions";
import { canManageOutletSales } from "@/lib/sale-authority";
import { boundedJsonText, RequestBodyError } from "@/lib/request-body";
import { sameOrigin } from "@/lib/request-origin";
import { parsePosExpense, postPosExpense, PosExpenseError } from "@/lib/pos-expenses";
import { posOutletCookie } from "@/lib/pos-outlet-preference";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
export const runtime = "nodejs";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return json({ error: "Silakan masuk kembali." }, 401);
  if (!hasPermission(user, "pos") || !hasAction(user, "pos", "create") || !sameOrigin(request)) return json({ error: "Permintaan tidak diizinkan." }, 403);
  try {
    const input = parsePosExpense(JSON.parse(await boundedJsonText(request, 350000)));
    if ((await cookies()).get(posOutletCookie(user.id))?.value !== input.outletId) throw new PosExpenseError("Outlet sudah berubah. Buka ulang form dari outlet POS yang dipilih.", 409);
    const result = await postPosExpense(getPrisma(), { id: user.id, name: user.name, employeeId: user.employeeId, canManage: canManageOutletSales(user) }, input);
    for (const path of ["/pos/pengeluaran", "/pos/riwayat", "/admin-malam/monitoring-outlet", "/menu-utama/dashboard", "/finance/laporan-akuntansi", "/selisih-setor", "/rekap-saldo"]) revalidatePath(path);
    return json({ success: "Pengeluaran berhasil disimpan.", id: result.id });
  } catch (error) {
    if (error instanceof RequestBodyError) return json({ error: error.message }, error.status);
    if (error instanceof PosExpenseError) return json({ error: error.message }, error.status);
    if (error instanceof SyntaxError) return json({ error: "Data pengeluaran tidak valid." }, 400);
    return json({ error: "Pengeluaran belum dapat dikonfirmasi. Coba ulang dengan data yang sama." }, 500);
  }
}
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return json({ error: "Silakan masuk kembali." }, 401);
  if (!hasPermission(user, "pos")) return json({ error: "Akses ditolak." }, 403);
  const key = new URL(request.url).searchParams.get("key") || "";
  if (!/^[a-f0-9-]{36}$/i.test(key)) return json({ error: "Kunci tidak valid." }, 400);
  const row = await getPrisma().posExpense.findFirst({ where: { postingKey: key, createdById: user.id }, select: { id: true } });
  return row ? json(row) : json({ error: "Belum tercatat." }, 404);
}
