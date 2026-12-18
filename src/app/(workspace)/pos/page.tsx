import { headers } from "next/headers";
import { canManageOutletSales } from "@/lib/sale-authority";
import { loadReceiptTemplates } from "@/lib/receipt-template-data";
import { hasAction } from "@/lib/permission-actions";
import { hasPermission } from "@/lib/permissions";
import { requireAccess } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { PosCashier } from "@/components/pos-cashier";
import { loadPosCatalog } from "@/lib/pos-catalog";
import { todayWib, parseCivilDate } from "@/lib/placements";
import { canRecordOutletCrew } from "@/lib/outlet-operations";
import Link from "next/link";
import { hasCashierCheckIn, cashierCaptureSelect } from "@/lib/pos-attendance";
import { cookies } from "next/headers";
import { posOutletCookie } from "@/lib/pos-outlet-preference";
export default async function PosPage({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string }>;
}) {
  const user = await requireAccess("pos");
  const query = await searchParams;
  const host = (await headers()).get("host") || "";
  const allowLocalTest = process.env.HRIS_LOCAL_MODE === "1" && process.env.RENDER !== "true" &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && user.roleSystemKey === "OWNER";
  const db = getPrisma(),
    today = todayWib(),
    canManage = canManageOutletSales(user);
  const masterQuery = {
    where: { active: true, closed: false, area: { active: true } },
    select: { id: true, name: true, area: { select: { name: true } } },
    orderBy: { name: "asc" as const },
  };
  const [receiptTemplates, catalog, assignments, allMasters, employees] = await Promise.all([
    loadReceiptTemplates(),
    loadPosCatalog(db),
    db.schedule.findMany({
      where: {
        date: parseCivilDate(today),
        status: { in: ["KERJA", "OPENINGAN"] },
        ...(!canManage ? { employeeId: user.employeeId || "NONE" } : {}),
      },
      select: { outletId: true, employeeId: true, updatedAt: true, portalCaptures: cashierCaptureSelect, attendance: { select: { status: true, checkInMinutes: true } } },
    }),
    canManage ? db.outlet.findMany(masterQuery) : Promise.resolve([]),
    db.employee.findMany({
      where: { active: true, ...(!canManage ? { id: user.employeeId || "NONE" } : {}) },
      select: {
        id: true,
        fullName: true,
        employeeCode: true,
        isTrainee: true,
        active: true,
        department: true,
        position: true,
      },
    }),
  ]);
  if (!canManage && !assignments.some(a => a.outletId && hasCashierCheckIn(a.attendance, a.portalCaptures, a.updatedAt))) {
    return <section className="panel mx-auto max-w-xl space-y-4 p-6 sm:p-8" aria-label="Absen masuk diperlukan">
      <span className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">POS belum dapat digunakan</span>
      <h2 className="text-xl font-bold">Absen masuk terlebih dahulu</h2>
      <p className="text-sm leading-relaxed text-slate-500">POS tersedia setelah jam masuk tercatat pada jadwal outlet Anda hari ini. Jika belum mendapat jadwal atau absensi belum sesuai, hubungi HR.</p>
      {hasPermission(user, "portal-karyawan") && <Link className="button-primary" href="/portal-karyawan/absensi">Buka Absen Saya</Link>}
      {!hasPermission(user, "portal-karyawan") && <p className="text-sm font-medium">Minta HR mencatat absensi masuk pada jadwal backup Anda.</p>}
    </section>;
  }
  const allowedAssignments = canManage ? assignments : assignments.filter(a => hasCashierCheckIn(a.attendance, a.portalCaptures, a.updatedAt));
  const masters = canManage
    ? allMasters
    : await db.outlet.findMany({
        ...masterQuery,
        where: {
          ...masterQuery.where,
          id: { in: allowedAssignments.map((a) => a.outletId).filter((id): id is string => !!id) },
        },
      });
  const outlets = masters.map((o) => ({ id: o.id, name: o.name, areaName: o.area.name }));
  const preferredOutlet = (await cookies()).get(posOutletCookie(user.id))?.value;
  const initialOutletId = outlets.find(outlet => outlet.id === preferredOutlet)?.id || outlets[0]?.id || "";
  const crews = employees.filter(canRecordOutletCrew).map((e) => ({
    id: e.id,
    name: e.fullName + (e.employeeCode ? " · " + e.employeeCode : ""),
    outletIds: allowedAssignments
      .filter((a) => a.employeeId === e.id)
      .map((a) => a.outletId)
      .filter((id): id is string => !!id),
  }));
  const draftId =
    hasAction(user, "pos", "create") &&
    typeof query.draft === "string" &&
    /^DRAFT-[A-Z0-9-]{1,80}$/.test(query.draft)
      ? query.draft
      : undefined;
  return (
    <>
      <PosCashier
        allowLocalTest={allowLocalTest}
        catalog={catalog}
        crews={crews}
        today={today}
        employeeId={user.employeeId || undefined}
        receiptTemplates={receiptTemplates}
        userId={user.id}
        userName={user.name}
        outlets={outlets}
        initialOutletId={initialOutletId}
        draftId={draftId}
        canUseDrafts={hasAction(user, "pos", "create")}
      />
    </>
  );
}
