import type { PrismaClient } from "@/generated/prisma/client";
import { StockError } from "@/lib/outlet-stock";
import { normalizeStockUnit, validStockUnit } from "@/lib/stock-units";

import { outletItemCategories } from "@/lib/outlet-item-categories";
export async function saveOutletItem(db: PrismaClient, actorId: string, form: FormData) {
  const get = (key: string) => String(form.get(key) || "").trim();
  const id = get("id"), operation = get("operation") || "SAVE";
  if (!["SAVE", "ARCHIVE", "RESTORE"].includes(operation)) throw new StockError("Tindakan tidak valid.");
  return db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"inventory-write"}))`;
    const old = id ? await tx.inventoryItem.findUnique({where: {id}, include: {_count: true}}) : null;
    let savedId = id;
    if (id && (!old || old.kind !== "OUTLET" || old.updatedAt.toISOString() !== get("version")))
      throw new StockError("Data master outlet sudah berubah. Muat ulang halaman.");
    if (operation !== "SAVE") {
      if (!old) throw new StockError("Barang outlet tidak ditemukan.");
      if (operation === "ARCHIVE" && (await tx.outletStockOrderLine.count({where: {itemId: id, order: {status: {in: ["REQUESTED", "SENT"]}}}})))
        throw new StockError("Selesaikan atau batalkan permintaan barang ini terlebih dahulu.");
      await tx.inventoryItem.update({where: {id}, data: {active: operation === "RESTORE"}});
    } else {
      const name = get("name").replace(/\s+/g, " "), category = get("category"), baseUnit = normalizeStockUnit(get("baseUnit")), warehouseItemId = get("warehouseItemId") || null;
      if (!name || name.length > 160 || !outletItemCategories.some(c => c === category) || !validStockUnit(baseUnit))
        throw new StockError("Isi nama, kategori, dan satuan barang dengan benar.");
      const key = "OUTLET:" + name.normalize("NFKC").toLocaleLowerCase("id-ID");
      const duplicate = await tx.inventoryItem.findUnique({where: {key}});
      if (duplicate && duplicate.id !== id) throw new StockError("Nama barang sudah ada di Master Barang Outlet, termasuk yang dinonaktifkan.");
      if (warehouseItemId) {
        const source = await tx.inventoryItem.findUnique({where: {id: warehouseItemId}});
        if (!source?.active || !["RAW", "SUB", "FINISHED"].includes(source.kind) || source.baseUnit !== baseUnit)
          throw new StockError("Pilih barang gudang aktif dengan satuan yang sama.");
      }
      if (old && (old.baseUnit !== baseUnit || (old.warehouseItemId !== null && old.warehouseItemId !== warehouseItemId)) && Object.values(old._count).some(n => n > 0))
        throw new StockError("Satuan dan hubungan gudang tidak dapat diubah setelah barang memiliki stok atau riwayat. Buat barang baru.");
      const data = {name, key, kind: "OUTLET", category, baseUnit, packagingUnit: baseUnit, warehouseItemId};
      if (old) await tx.inventoryItem.update({where: {id}, data});
      else savedId = (await tx.inventoryItem.create({data})).id;
    }
    await tx.securityEvent.create({data: {action: "OUTLET_ITEM_" + operation, userId: actorId, outcome: "SUCCESS", metadata: {id: savedId, name: old?.name || get("name")}}});
  });
}
