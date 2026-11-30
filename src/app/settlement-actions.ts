"use server";
import { requireAccess } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { operationalCash } from "@/lib/outlet-operations";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/lib/form-state";
import { settlementLeft, SETTLEMENT_PENDING_START } from "@/lib/settlements";
import { parseCivilDate, todayWib } from "@/lib/placements";
class SettlementError extends Error {}
export async function paySettlement(_: FormState, form: FormData): Promise<FormState> {
  await requireAccess("selisih-setor", "edit");
  const actor = await requireAccess("selisih-setor");
  const reviewId = String(form.get("reviewId") || ""), version = String(form.get("version") || ""), postingKey = String(form.get("postingKey") || ""), notes = String(form.get("notes") || "").trim(), raw = String(form.get("amount") || "");
  let date: Date;
  try { date = parseCivilDate(String(form.get("date") || "")); } catch { return { error: "Isi tanggal pembayaran yang valid." }; }
  const amount = Number(raw);
  if (!/^[0-9a-f-]{36}$/i.test(postingKey) || !reviewId || !/^\d+$/.test(raw) || !Number.isSafeInteger(amount) || amount <= 0 || amount > 1000000000 || !notes || notes.length > 500 || date > parseCivilDate(todayWib())) return { error: "Isi pembayaran rupiah bulat, tanggal sampai hari ini, dan keterangan (maksimal 500 karakter)." };
  try {
    await getPrisma().$transaction(async tx => {
      const candidate = await tx.settlementReview.findUnique({ where: { id: reviewId } });
      if (!candidate) throw new SettlementError("Selisih tidak ditemukan.");
      await tx.$executeRaw`SELECT id FROM employees WHERE id=${candidate.employeeId} FOR UPDATE`;
      const existing = await tx.manualSettlementPayment.findUnique({ where: { postingKey } });
      if (existing) {
        if (existing.reviewId !== reviewId || existing.amount !== amount || +existing.date !== +date || existing.notes !== notes || existing.createdById !== actor.id) throw new SettlementError("Kunci pembayaran sudah digunakan untuk data berbeda.");
        return;
      }
      const review = await tx.settlementReview.findUnique({ where: { id: reviewId }, include: { deductions: true, manualPayments: true } });
      if (!review || review.status !== "APPROVED" || review.date < SETTLEMENT_PENDING_START || review.sourceVersion !== version) throw new SettlementError("Data selisih berubah. Muat ulang rincian sebelum mencatat pembayaran.");
      if (date < review.date || amount > settlementLeft(review)) throw new SettlementError("Pembayaran melebihi sisa selisih atau tanggalnya sebelum rekap.");
      await tx.manualSettlementPayment.create({ data: { postingKey, reviewId, amount, date, notes, createdById: actor.id } });
    });
  } catch (e) { return { error: e instanceof SettlementError ? e.message : "Pembayaran belum tersimpan. Coba kembali." }; }
  for (const route of ["/selisih-setor", "/rekap-saldo", "/payroll"]) revalidatePath(route);
  return { success: "Pembayaran dicatat. Sisa selisih dan potongan payroll diperbarui." };
}
export async function decideSettlement(_: FormState, form: FormData): Promise<FormState> {
  await requireAccess("selisih-setor", "approve");
  const user = await requireAccess("selisih-setor");
  const id = String(form.get("operationId") || ""),
    version = String(form.get("version") || ""),
    decision = String(form.get("decision") || ""),
    notes = String(form.get("notes") || "").trim();
  if (
    !id ||
    !version ||
    !["APPROVED", "REJECTED"].includes(decision) ||
    notes.length > 1000 ||
    (decision === "REJECTED" && !notes)
  )
    return { error: "Pilih keputusan dan isi alasan penolakan (maksimal 1.000 karakter)." };
  try {
    await getPrisma().$transaction(async (tx) => {
      const candidate = await tx.outletOperation.findUnique({ where: { id } });
      if (!candidate) throw new SettlementError("Rekap tidak ditemukan.");
      const key = candidate.outletId + "|" + candidate.date.toISOString().slice(0, 10);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key},0))`;
      const row = await tx.outletOperation.findUnique({ where: { id } });
      if (!row || row.updatedAt.toISOString() !== version)
        throw new SettlementError(
          "Rekap sudah berubah. Muat ulang dan periksa angka terbaru sebelum diproses.",
        );
      if (row.date < SETTLEMENT_PENDING_START) throw new SettlementError("Selisih sebelum 16 November 2026 tidak termasuk rekap saldo ini.");
      if (row.cashReceived == null)
        throw new SettlementError(
          "REAL belum diisi. Catat setoran diterima di Monitoring Outlet terlebih dahulu.",
        );
      const cash = operationalCash(row),
        difference = row.cashReceived - cash;
      if (Math.abs(cash) > 2147483647)
        throw new SettlementError(
          "CASH di luar batas nominal. Periksa isian penjualan dan pembayaran terlebih dahulu.",
        );
      if (difference === 0)
        throw new SettlementError("Setoran sudah sesuai, tidak ada selisih untuk diproses.");
      await tx.$executeRaw`SELECT id FROM employees WHERE id=${row.crewId} FOR UPDATE`;
      const previous = await tx.settlementReview.findFirst({
        where: { operationId: id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      if (previous?.status === "APPROVED" || previous?.sourceVersion === version)
        throw new SettlementError(
          "Selisih ini sudah diproses. Riwayat persetujuan tetap tersimpan.",
        );
      await tx.settlementReview.create({
        data: {
          operationId: id,
          employeeId: row.crewId,
          employeeName: row.crewName,
          outletName: row.outletName,
          date: row.date,
          expectedCash: cash,
          receivedCash: row.cashReceived,
          amount: decision === "APPROVED" ? Math.max(0, -difference) : 0,
          sourceVersion: version,
          status: decision as "APPROVED" | "REJECTED",
          notes,
          createdById: user.id,
        },
      });
    });
  } catch (e) {
    return {
      error:
        e instanceof SettlementError
          ? e.message
          : "Keputusan belum tersimpan. Muat ulang dan coba kembali.",
    };
  }
  for (const path of ["/selisih-setor", "/payroll", "/rekap-saldo"]) revalidatePath(path);
  return {
    success:
      decision === "APPROVED"
        ? "Selisih disetujui. Kekurangan setoran tersedia untuk dipotong melalui payroll."
        : "Selisih ditolak dan alasan tersimpan.",
  };
}
