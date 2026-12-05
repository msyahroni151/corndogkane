"use server";

import { cookies } from "next/headers";
import { requireAccess } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { canManageOutletSales } from "@/lib/sale-authority";
import { hasCashierCheckIn, cashierCaptureSelect } from "@/lib/pos-attendance";
import { parseCivilDate, todayWib } from "@/lib/placements";
import { posOutletCookie } from "@/lib/pos-outlet-preference";

export async function selectPosOutlet(outletId: string) {
  const user = await requireAccess("pos");
  if (typeof outletId !== "string" || !outletId || outletId.length > 120) throw new Error("Outlet tidak valid.");
  const db = getPrisma();
  const outlet = await db.outlet.findFirst({ where: { id: outletId, active: true, closed: false, area: { active: true } }, select: { id: true } });
  if (!outlet) throw new Error("Outlet tidak tersedia.");
  if (!canManageOutletSales(user)) {
    const schedules = await db.schedule.findMany({ where: { outletId, employeeId: user.employeeId || "NONE", date: parseCivilDate(todayWib()), status: { in: ["KERJA", "OPENINGAN"] } }, select: { updatedAt: true, portalCaptures: cashierCaptureSelect, attendance: { select: { status: true, checkInMinutes: true } } } });
    if (!schedules.some(row => hasCashierCheckIn(row.attendance, row.portalCaptures, row.updatedAt))) throw new Error("Absen masuk di outlet terlebih dahulu.");
  }
  (await cookies()).set(posOutletCookie(user.id), outletId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 90, secure: process.env.NODE_ENV === "production" && process.env.HRIS_LOCAL_MODE !== "1" });
}
