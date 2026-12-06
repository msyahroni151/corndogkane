import { createHash } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { parseCivilDate, todayWib } from "@/lib/placements";
import { canRecordOutletCrew, operationalCash } from "@/lib/outlet-operations";
import { hasCashierCheckIn, cashierCaptureSelect } from "@/lib/pos-attendance";
import { canReviseAutomaticSettlement } from "@/lib/settlements";
import { prepareExpensePhoto, PosExpenseError } from "@/lib/pos-expense-photo";
export { PosExpenseError } from "@/lib/pos-expense-photo";
export function parsePosExpense(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new PosExpenseError("Data pengeluaran tidak valid.");
  const b = raw as Record<string, unknown>;
  if (typeof b.key !== "string" || !/^[a-f0-9-]{36}$/i.test(b.key) || typeof b.outletId !== "string" || !b.outletId || b.outletId.length > 120) throw new PosExpenseError("Pilih outlet POS yang valid.");
  if (typeof b.description !== "string" || b.description.trim().length < 3 || b.description.trim().length > 500) throw new PosExpenseError("Keterangan pengeluaran wajib diisi 3–500 karakter.");
  if (typeof b.amount !== "number" || !Number.isSafeInteger(b.amount) || b.amount < 1 || b.amount > 1000000000) throw new PosExpenseError("Nominal pengeluaran harus Rp1 sampai Rp1.000.000.000.");
  if (typeof b.date !== "string") throw new PosExpenseError("Tanggal pengeluaran tidak valid.");
  try { parseCivilDate(b.date); } catch { throw new PosExpenseError("Tanggal pengeluaran tidak valid."); }
  if (b.photo != null && typeof b.photo !== "string") throw new PosExpenseError("Foto bukti pengeluaran tidak valid.");
  return { key: b.key, outletId: b.outletId, date: b.date, description: b.description.trim(), amount: b.amount, photo: typeof b.photo === "string" ? b.photo : "" };
}
export async function postPosExpense(db: PrismaClient, actor: { id: string; name: string; employeeId?: string | null; canManage: boolean }, input: ReturnType<typeof parsePosExpense>) {
  const photo = input.photo ? await prepareExpensePhoto(input.photo) : null;
  const requestHash = createHash("sha256").update(JSON.stringify({ actor: actor.id, ...input })).digest("hex");
  return db.$transaction(async tx => {
    const previous = await tx.posExpense.findUnique({ where: { postingKey: input.key }, select: { id: true, requestHash: true, createdById: true } });
    if (previous) {
      if (previous.requestHash !== requestHash || previous.createdById !== actor.id) throw new PosExpenseError("Kunci pengeluaran sudah dipakai untuk data lain.", 409);
      return { id: previous.id };
    }
    if (input.date > todayWib() || !actor.canManage && input.date !== todayWib()) throw new PosExpenseError("Pengeluaran crew hanya dapat dicatat untuk hari ini.");
    const date = parseCivilDate(input.date);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.outletId + "|" + input.date},0))`;
    // Recheck after the day lock to make concurrent retries idempotent.
    const retry = await tx.posExpense.findUnique({ where: { postingKey: input.key }, select: { id: true, requestHash: true, createdById: true } });
    if (retry) { if (retry.requestHash !== requestHash || retry.createdById !== actor.id) throw new PosExpenseError("Kunci pengeluaran sudah dipakai.", 409); return { id: retry.id }; }
    const outlet = await tx.outlet.findUnique({ where: { id: input.outletId }, include: { area: { select: { active: true } } } });
    if (!outlet?.active || outlet.closed || !outlet.area.active) throw new PosExpenseError("Outlet tidak aktif.");
    if ((await tx.outletDailyStatus.findUnique({ where: { outletId_date: { outletId: outlet.id, date } } }))?.closed) throw new PosExpenseError("Outlet tercatat tutup pada tanggal ini.", 409);
    let day = await tx.outletOperation.findUnique({ where: { outletId_date: { outletId: outlet.id, date } } });
    const schedule = await tx.schedule.findFirst({ where: { outletId: outlet.id, date, status: { in: ["KERJA", "OPENINGAN"] }, ...(!actor.canManage ? { employeeId: actor.employeeId || "NONE" } : {}) }, include: { attendance: true, employee: true }, orderBy: { id: "asc" } });
    if (!actor.canManage) {
      if (!schedule || !canRecordOutletCrew(schedule.employee)) throw new PosExpenseError("Anda tidak dijadwalkan pada outlet ini.", 403);
      await tx.$executeRaw`SELECT id FROM schedules WHERE id=${schedule.id} FOR SHARE`;
      const checked = await tx.schedule.findUnique({ where: { id: schedule.id }, include: { attendance: true, portalCaptures: cashierCaptureSelect } });
      if (!checked || checked.employeeId !== actor.employeeId || checked.outletId !== outlet.id || !["KERJA", "OPENINGAN"].includes(checked.status) || !hasCashierCheckIn(checked.attendance, checked.portalCaptures, checked.updatedAt)) throw new PosExpenseError("Absen masuk terlebih dahulu sebelum mencatat pengeluaran.", 403);
    }
    if (!day) {
      if (!schedule || !canRecordOutletCrew(schedule.employee)) throw new PosExpenseError("Belum ada jadwal crew aktif untuk outlet dan tanggal ini.");
      day = await tx.outletOperation.create({ data: { outletId: outlet.id, outletName: outlet.name, date, crewId: schedule.employeeId, crewName: schedule.employeeName, items: {}, totalGross: 0, hasManual: false, createdById: actor.id, updatedById: actor.id, salesSource: "POS" } });
    }
    const amount = (day.expenseAmount || 0) + input.amount;
    if (amount > 1000000000) throw new PosExpenseError("Total pengeluaran hari ini melewati batas nominal.");
    const approved = await tx.settlementReview.findFirst({ where: { operationId: day.id, status: "APPROVED" }, include: { deductions: true, manualPayments: true } });
    if (approved && !canReviseAutomaticSettlement(approved) && approved.expectedCash !== operationalCash({ ...day, expenseAmount: amount })) throw new PosExpenseError("Rekap ini sudah memiliki penyelesaian selisih setoran. Hubungi Finance untuk koreksi.", 409);
    const expense = await tx.posExpense.create({ data: { postingKey: input.key, requestHash, operationId: day.id, description: input.description, previousNotes: day.expenseNotes, amount: input.amount, photo, creatorName: actor.name.slice(0, 150), createdById: actor.id }, select: { id: true } });
    await tx.outletOperation.update({ where: { id: day.id }, data: { expenseAmount: amount, expenseNotes: [day.expenseNotes, `[POS] ${input.description}`].filter(Boolean).join("\n").slice(0, 1000), updatedById: actor.id } });
    return expense;
  }, { timeout: 20000 });
}
