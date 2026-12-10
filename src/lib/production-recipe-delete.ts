import type { PrismaClient } from "@/generated/prisma/client";
import { canDeleteProductionRecipe } from "@/lib/production-recipe-access";

function invalid(message: string): never { const error = new Error(message); error.name = "RecipeValidation"; throw error; }
export async function deleteProductionRecipeOutput(db: PrismaClient, actor: { id: string; email: string }, id: string, version: string) {
  if (!canDeleteProductionRecipe(actor)) invalid("Delete Resep Produksi hanya tersedia untuk akun msyahroni151@gmail.com.");
  if (!id || !version) invalid("Muat ulang data sebelum menghapus.");
  return db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"inventory-write"}))`;
    const item = await tx.inventoryItem.findUnique({ where: { id }, include: { _count: true } });
    if (!item || !["SUB", "FINISHED"].includes(item.kind)) invalid("Pilih data hasil produksi yang tersedia.");
    if (item.updatedAt.toISOString() !== version) invalid("Data sudah berubah. Tutup popup dan muat ulang sebelum menghapus.");
    if (Object.entries(item._count).some(([key, count]) => key !== "recipe" && count > 0))
      invalid("Data hasil produksi masih digunakan oleh stok, transaksi, rencana produksi, atau resep lain. Penghapusan tidak dilakukan agar riwayat tetap utuh.");
    await tx.inventoryRecipe.deleteMany({ where: { outputId: id } });
    await tx.inventoryItem.delete({ where: { id } });
    await tx.securityEvent.create({ data: { userId: actor.id, action: "PRODUCTION_RECIPE_DELETED", outcome: "SUCCESS", metadata: { itemId: id, name: item.name, kind: item.kind } } });
  }, { timeout: 15000 });
}
