import { currentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getPrisma } from "@/lib/db";
import { todayWib, parseCivilDate } from "@/lib/placements";
import { monthWindow, type RevenueData } from "@/lib/outlet-revenue-comparison";
export async function GET(request: Request) {
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
  const user = await currentUser();
  if (!user) return json({ error: "Silakan masuk kembali." }, 401);
  if (!hasPermission(user, "dashboard")) return json({ error: "Akses dashboard ditolak." }, 403);
  const q = new URL(request.url).searchParams, months: [string, string] = [q.get("month") || "", q.get("compare") || ""];
  let windows;
  try { windows = months.map(monthWindow); if (months[0] === months[1]) throw Error("Pilih dua bulan yang berbeda."); }
  catch (e) { return json({ error: e instanceof Error ? e.message : "Pilih bulan yang valid." }, 400); }
  const db = getPrisma();
  const [outlets, entries] = await Promise.all([
    db.outlet.findMany({ select: { id: true, name: true, ownershipType: true, active: true, closed: true }, orderBy: { name: "asc" } }),
    db.outletOperation.findMany({ where: { OR: windows.map(w => ({ date: { gte: parseCivilDate(w.from), lte: parseCivilDate(w.to) } })) }, select: { outletId: true, date: true, totalGross: true, salesPending: true }, orderBy: [{ date: "asc" }, { outletId: "asc" }] }),
  ]);
  const data: RevenueData = { months, outlets, entries: entries.map(e => ({ outletId: e.outletId, date: e.date.toISOString().slice(0, 10), gross: e.totalGross, pending: e.salesPending })), today: todayWib() };
  return json(data);
}
