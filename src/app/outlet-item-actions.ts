"use server";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { saveOutletItem } from "@/lib/outlet-item-master";
import { StockError } from "@/lib/outlet-stock";
import type { FormState } from "@/lib/form-state";
export async function manageOutletItem(_: FormState, form: FormData): Promise<FormState> {
  const operation = String(form.get("operation") || "SAVE");
  const user = await requireAccess("control-stok", operation === "ARCHIVE" ? "delete" : form.get("id") ? "edit" : "create");
  try { await saveOutletItem(getPrisma(), user.id, form); }
  catch (e) { return {error: e instanceof StockError ? e.message : "Master barang outlet belum tersimpan. Muat ulang dan coba lagi."}; }
  revalidatePath("/control-stok");
  return {success: "Master barang outlet berhasil disimpan."};
}
