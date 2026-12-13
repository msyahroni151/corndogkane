"use server";
import { createHash } from "node:crypto";
import { masterReceiptLine } from "@/lib/purchase-packaging";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { todayWib, parseCivilDate } from "@/lib/placements";
import { parseGoodsReceipt } from "@/lib/goods-receipts";
import type { FormState } from "@/lib/form-state";
function invalid(message: string): never {
  const e = new Error(message);
  e.name = "ReceiptValidation";
  throw e;
}
export async function createGoodsReceipt(_: FormState, form: FormData): Promise<FormState> {
  await requireAccess("barang-masuk", "create");
  const user = await requireAccess("barang-masuk");
  let data: ReturnType<typeof parseGoodsReceipt>;
  try {
    data = parseGoodsReceipt(form, todayWib());
  } catch (e) {
    return {
      error:
        e instanceof SyntaxError
          ? "Data barang tidak valid. Muat ulang form dan coba lagi."
          : (e as Error).message,
    };
  }
  const requestHash = createHash("sha256").update(JSON.stringify(data)).digest("hex");
  try {
    await getPrisma().$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"inventory-write"}))`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"GOODS:" + data.postingKey}))`;
        const existing = await tx.goodsReceipt.findUnique({
          where: { postingKey: data.postingKey },
        });
        if (existing) {
          if (existing.requestHash !== requestHash)
            invalid("Form ini sudah disimpan dengan data berbeda. Buka form baru.");
          return;
        }
        if (data.supplierId)
          await tx.$executeRaw`SELECT id FROM partners WHERE id=${data.supplierId} FOR UPDATE`;
        const supplier = data.supplierId
          ? await tx.partner.findUnique({ where: { id: data.supplierId } })
          : null;
        if (data.supplierId && (!supplier || supplier.kind !== "SUPPLIER"))
          invalid("Supplier tidak ditemukan. Pilih supplier yang terdaftar.");
        const masters = await tx.inventoryItem.findMany({where:{id:{in:data.lines.map(line=>line.itemId)}}});
        const resolvedLines = data.lines.map(line => {
          const master = masters.find(item=>item.id===line.itemId);
          if(!master) invalid("Barang tidak ditemukan. Pilih barang dari master Stok & Inventori.");
          try { return masterReceiptLine(master, line); }
          catch(error) { return invalid(error instanceof Error ? error.message : "Konversi barang tidak valid."); }
        });
        const receipt = await tx.goodsReceipt.create({
          data: {
            postingKey: data.postingKey,
            requestHash,
            date: parseCivilDate(data.date),
            supplierId: supplier?.id || null,
            supplierName: supplier?.name || null,
            paymentMethod: data.paymentMethod,
            paid: data.paid,
            porterFee: data.porterFee,
            total: data.total,
            notes: data.notes || null,
            createdById: user.id,
            lines: {
              create: resolvedLines,
            },
          },
          include: { lines: true },
        });
        await tx.inventoryBatch.createMany({
          data: receipt.lines.map((line) => ({
            itemId: line.itemId,
            sourceLineId: line.id,
            receivedAt: receipt.date,
            baseUnit: line.baseUnit,
            initialQuantity: line.quantity,
            remainingQuantity: line.quantity,
            initialValue: line.amount,
            remainingValue: line.amount,
          })),
        });
        if (supplier && !data.paid) {
          if (supplier.outstandingDebt + data.total > 1_000_000_000)
            invalid("Saldo hutang supplier melewati batas Rp1 miliar.");
          await tx.partner.update({
            where: { id: supplier.id },
            data: { outstandingDebt: { increment: data.total } },
          });
        }
      },
      { timeout: 15000 },
    );
  } catch (e) {
    return {
      error:
        e instanceof Error && e.name === "ReceiptValidation"
          ? e.message
          : "Barang masuk belum tersimpan. Periksa koneksi dan coba lagi.",
    };
  }
  for (const path of ["/barang-masuk", "/stok-inventory", "/supplier", "/dashboard-inventory"])
    revalidatePath(path);
  return { success: "Barang masuk berhasil disimpan." };
}
