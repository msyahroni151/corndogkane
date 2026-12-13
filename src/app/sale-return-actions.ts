"use server";
import { currentUser } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { requestSaleReturn, reviewSaleReturn, SaleReturnError } from "@/lib/sale-returns";
import type { FormState } from "@/lib/form-state";
const value=(f:FormData,k:string)=>String(f.get(k)||"").trim();
function refresh(){for(const path of ["/retur-pembeli","/pos/riwayat","/admin-malam/monitoring-outlet","/menu-utama/dashboard","/portal-karyawan","/payroll","/bonus","/selisih-setor"])revalidatePath(path);}
export async function submitSaleReturn(_:FormState,form:FormData):Promise<FormState>{
 const user=await currentUser();if(!user)return {error:"Silakan masuk kembali."};
 try{
  const ids=form.getAll("lineId").map(String);if(ids.length>100)throw new SaleReturnError("Terlalu banyak item.");
  const lines=ids.map(id=>({lineId:id,quantity:Number(value(form,"quantity:"+id))})).filter(l=>l.quantity!==0);
  const id=await requestSaleReturn(getPrisma(),user,{key:value(form,"requestKey"),saleId:value(form,"saleId"),reason:value(form,"reason"),lines});
  refresh();return {success:`Pengajuan ${id} terkirim. Nominal pesanan belum berubah sampai admin menyetujui.`};
 }catch(e){return {error:e instanceof SaleReturnError?e.message:"Pengajuan belum tersimpan. Coba ulang dengan data yang sama."};}
}
export async function decideSaleReturn(_:FormState,form:FormData):Promise<FormState>{
 const user=await currentUser();if(!user)return {error:"Silakan masuk kembali."};
 try{const decision=value(form,"decision");await reviewSaleReturn(getPrisma(),user,{id:value(form,"id"),decision,notes:value(form,"notes")});refresh();return {success:decision==="APPROVED"?"Retur disetujui. Jumlah terjual dan nominal pembayaran sudah dikoreksi.":"Pengajuan retur ditolak. Pesanan tetap."};}
 catch(e){return {error:e instanceof SaleReturnError?e.message:"Keputusan belum tersimpan. Muat ulang dan periksa status pengajuan."};}
}
