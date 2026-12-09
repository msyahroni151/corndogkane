import { posProductTotals } from "@/lib/pos-product-totals";
import { hasAction } from "@/lib/permission-actions";
import { sameOrigin } from "@/lib/request-origin";
import { boundedJsonText, RequestBodyError } from "@/lib/request-body";
import { InputError, saveOutletOperation } from "@/lib/outlet-operation-write";
import { hasOutletWorkSchedule } from "@/lib/outlet-schedule-data";
import { salesAmounts } from "@/lib/daily-sales";
import { SaleError } from "@/lib/sale-input";
import { revalidatePath } from "next/cache";
import { BonusSyncError } from "@/lib/outlet-bonus-ledger";
import { currentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getPrisma } from "@/lib/db";
import { parseCivilDate } from "@/lib/placements";
import { snapshotItems, canRecordOutletCrew } from "@/lib/outlet-operations";
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
async function access() {
  const user = await currentUser();
  if (!user) return json({ error: "Silakan masuk kembali." }, 401);
  if (!hasPermission(user, "monitoring-outlet")) return json({ error: "Akses ditolak." }, 403);
  return user;
}
export async function GET(request: Request) {
  const user = await access();
  if (user instanceof Response) return user;
  const query = new URL(request.url).searchParams,
    outletId = query.get("outletId") || "";
  let date: Date;
  try {
    date = parseCivilDate(query.get("date") || "");
  } catch {
    return json({ error: "Tanggal operasional tidak valid." }, 400);
  }
  const db = getPrisma(),
    outlet = await db.outlet.findUnique({
      where: { id: outletId },
      select: { active: true, closed: true, dailyRate: true, name: true },
    });
  if (!outlet || !outlet.active || outlet.closed)
    return json({ error: "Outlet tidak aktif atau tidak ditemukan." }, 404);
  const where = { outletId_date: { outletId, date } };
  const [entry, dailyStatus, scheduled] = await Promise.all([
    db.outletOperation.findUnique({ where }),
    db.outletDailyStatus.findUnique({ where, select: { closed: true } }),
    hasOutletWorkSchedule(db, outletId, date),
  ]);
  const workSchedules = await db.schedule.findMany({ where: { outletId, date, status: { in: ["KERJA", "OPENINGAN"] } }, select: { employeeId: true, status: true } });
  const selected = [entry?.crewId, entry?.openingCrewId].filter((id): id is string => !!id);
  const employees = await db.employee.findMany({
    where: { OR: [{ active: true }, { id: { in: selected } }] },
    orderBy: { fullName: "asc" },
    select: {
      id: true,
      fullName: true,
      employeeCode: true,
        isTrainee: true,
      active: true,
      position: true,
      department: true,
    },
  });
  const manual = entry?.hasManual ? salesAmounts(entry.manualSales) : null;
  const items = snapshotItems(
    entry?.manualSales && typeof entry.manualSales === "object" && !Array.isArray(entry.manualSales)
      ? (entry.manualSales as { items?: unknown }).items || entry.items
      : entry?.items,
  );
  const ledger = entry
    ? await db.saleTransaction.findMany({
        where: { operationId: entry.id },
        select: { total: true, method: true },
      })
    : [];
  const live = {
    totalGross: ledger.reduce((n, r) => n + r.total, 0),
    qris: 0,
    gofood: 0,
    grabfood: 0,
    shopeefood: 0,
  };
  for (const row of ledger) {
    const key = (
      {
        QRIS: "qris",
        GoFood: "gofood",
        "Grab Food": "grabfood",
        "Shopee Food": "shopeefood",
      } as const
    )[row.method as "QRIS" | "GoFood" | "Grab Food" | "Shopee Food"];
    if (key) live[key] += row.total;
  }

  const productGroups = entry ? await db.saleLine.groupBy({ by: ["productName", "customization"], where: { sale: { operationId: entry.id } }, _sum: { quantity: true } }) : [];
  return json({
    liveProductTotals: posProductTotals(productGroups.map(line => ({ productName: line.productName, quantity: line._sum.quantity || 0, customization: line.customization }))),
    recordedClosed: dailyStatus?.closed ?? false,
    openingScheduled: workSchedules.some(day => day.status === "OPENINGAN"),
    openingCrewIds: workSchedules.map(day => day.employeeId),
    scheduled,
    liveSales: ledger.length ? live : null,
    dailyRate: outlet.dailyRate,
    outletName: outlet.name,
    entry: entry
      ? {
          hasManual: entry.hasManual,
          salesSource: entry.salesSource,
          version: entry.updatedAt.toISOString(),
          crewId: entry.crewId,
          isOpening: entry.isOpening,
          openingCrewId: entry.openingCrewId,
          openingCrewLabel: employees.find(employee => employee.id === entry.openingCrewId)?.employeeCode?.trim() || entry.openingCrewName,
          crewLabel:
            employees.find((employee) => employee.id === entry.crewId)?.employeeCode?.trim() ||
            entry.crewName,
          trainingCrewName: entry.trainingCrewName,
          doughUsed: entry.doughUsed,
          expenseAmount: entry.expenseAmount,
          expenseNotes: entry.expenseNotes,
          cashReceived: entry.cashReceived,
          bonusDailyRate: entry.bonusDailyRate,
          quantities: Object.fromEntries(
            Object.entries(items).map(([key, item]) => [key, item.quantity]),
          ),
          unitPrices: Object.fromEntries(
            Object.entries(items).map(([key, item]) => [key, item.unitPrice]),
          ),
          qris: manual?.qris ?? entry.qris,
          gofood: manual?.gofood ?? entry.gofood,
          grabfood: manual?.grabfood ?? entry.grabfood,
          shopeefood: manual?.shopeefood ?? entry.shopeefood,
        }
      : null,
    employees: employees
      .filter(canRecordOutletCrew)
      .map((employee) => ({
        id: employee.id,
        name: employee.employeeCode?.trim() || (employee.isTrainee ? employee.fullName + " [Training]" : "Kode belum diisi"),
        active: employee.active,
        isTrainee: employee.isTrainee,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "id-ID", { numeric: true })),
  });
}
export async function POST(request: Request) {
  const user = await access();
  if (user instanceof Response) return user;
  if (!sameOrigin(request)) return json({ error: "Permintaan tidak diizinkan." }, 403);
  if (!hasAction(user, "monitoring-outlet", "create"))
    return Response.json({ error: "Izin aksi ditolak." }, { status: 403 });
  try {
    const raw = await boundedJsonText(request, 20000);
    if (raw.length > 20000) throw new InputError("Data terlalu besar.");
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new InputError("Data tidak valid.");
    }
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new InputError("Data tidak valid.");
    if (body.action === "daily-status")
      return json(
        { error: "Status operasional mengikuti jadwal outlet. Muat ulang halaman." },
        409,
      );
    await saveOutletOperation(body, user.id, undefined, {
      createOnly: !hasAction(user, "monitoring-outlet", "edit"),
      requireWorkSchedule: true,
    });
  } catch (error) {
    if (error instanceof RequestBodyError)
      return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof SaleError) return json({ error: error.message }, 409);
    if (error instanceof BonusSyncError) return json({ error: error.message }, 409);
    if (error instanceof InputError) return json({ error: error.message }, error.status);
    const code = error instanceof Error && "code" in error ? String(error.code) : "";
    console.error(
      JSON.stringify({
        event: "outlet_operation_save_failed",
        code: /^P\d{4}$/.test(code) ? code : "UNKNOWN",
      }),
    );
    if (code === "P2024" || code === "P2028")
      return json(
        { error: "Proses simpan melewati batas waktu server. Coba simpan kembali." },
        503,
      );
    if (code === "P2034")
      return json({ error: "Rekap sedang diproses bersamaan. Coba simpan kembali." }, 409);
    return json({ error: "Server gagal menyimpan rekap. Coba kembali beberapa saat lagi." }, 500);
  }
  try {
    for (const path of [
      "/bonus",
      "/payroll",
      "/rekap-saldo",
      "/selisih-setor",
      "/menu-utama/dashboard",
      "/admin-malam/monitoring-outlet",
      "/finance/laporan-akuntansi",
    ])
      revalidatePath(path);
  } catch {
    console.error(JSON.stringify({ event: "outlet_operation_revalidation_failed" }));
  }
  return json({ success: "Rekap operasional berhasil disimpan." });
}
