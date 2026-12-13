import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { allocateBusinessId } from "@/lib/business-id";
import { refreshDailySales } from "@/lib/daily-sales";
import { hasAction } from "@/lib/permission-actions";
import { customizationLabels, readStoredCustomization } from "@/lib/pos-customization";

export class SaleReturnError extends Error {}
export type ReturnActor = Parameters<typeof hasAction>[0] & { id: string; employeeId?: string | null; roleName?: string };
export const saleReturnStatus: Record<string,string> = { PENDING:"Menunggu admin", APPROVED:"Disetujui", REJECTED:"Ditolak" };
export function canReviewSaleReturns(actor: ReturnActor) {
  const nightAdmin=actor.roleName?.trim().replace(/\s+/g," ").toUpperCase()==="ADMIN OPERASIONAL MALAM";
  return actor.roleSystemKey==="OWNER" || !!nightAdmin && hasAction(actor,"monitoring-outlet","edit");
}
export function canReadReturnSale(actor: ReturnActor, sale: {createdById:string;crewId:string}) {
  return canReviewSaleReturns(actor) || sale.createdById===actor.id || sale.crewId===actor.employeeId;
}
export function returnSelection(lines: {id:string;quantity:number;unitPrice:number;productName:string;customization?:unknown}[], input: {lineId:string;quantity:number}[]) {
  if(!Array.isArray(input)||!input.length||input.length>100) throw new SaleReturnError("Pilih minimal satu item yang diretur.");
  const seen=new Set<string>();
  const selected=input.map(row=>{
    const line=lines.find(l=>l.id===row.lineId);
    if(!line||seen.has(row.lineId)||!Number.isSafeInteger(row.quantity)||row.quantity<1||row.quantity>line.quantity)
      throw new SaleReturnError("Jumlah retur melebihi sisa pesanan atau item tidak valid. Muat ulang rincian pesanan.");
    seen.add(row.lineId);
    const labels=customizationLabels(readStoredCustomization(line.customization));
    return {saleLineId:line.id,productName:line.productName+(labels.length?" · "+labels.join(" · "):""),quantity:row.quantity,unitPrice:line.unitPrice,amount:row.quantity*line.unitPrice};
  });
  const amount=selected.reduce((n,l)=>n+l.amount,0);
  if(!Number.isSafeInteger(amount)||amount<=0) throw new SaleReturnError("Nominal retur harus lebih dari nol.");
  return {selected,amount};
}
export async function requestSaleReturn(db:PrismaClient,actor:ReturnActor,input:{key:string;saleId:string;reason:string;lines:{lineId:string;quantity:number}[]}) {
  if(!hasAction(actor,"pos","create")&&!hasAction(actor,"retur-pembeli","create")) throw new SaleReturnError("Anda tidak memiliki akses pengajuan retur.");
  if(!/^[a-f0-9-]{36}$/i.test(input.key)||input.reason.trim().length<5||input.reason.length>2000) throw new SaleReturnError("Isi alasan retur antara 5 dan 2000 karakter.");
  const hash=createHash("sha256").update(JSON.stringify({actor:actor.id,...input})).digest("hex");
  return db.$transaction(async tx=>{
    const initial=await tx.saleTransaction.findUnique({where:{id:input.saleId}});
    if(!initial||initial.source!=="POS"||!canReadReturnSale(actor,initial)) throw new SaleReturnError("Pesanan tidak ditemukan atau tidak dapat diakses.");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${initial.outletId+"|"+initial.date.toISOString().slice(0,10)},0))`;
    const prior=await tx.saleReturn.findUnique({where:{requestKey:input.key}});
    if(prior){if(prior.requestHash!==hash)throw new SaleReturnError("Kunci pengajuan sudah digunakan. Muat ulang halaman.");return prior.id;}
    const sale=await tx.saleTransaction.findUniqueOrThrow({where:{id:initial.id},include:{lines:true}});
    if(await tx.saleReturn.count({where:{saleId:sale.id,status:"PENDING"}})) throw new SaleReturnError("Pesanan ini masih memiliki pengajuan retur yang menunggu admin.");
    const {selected,amount}=returnSelection(sale.lines,input.lines);
    if(amount>sale.total) throw new SaleReturnError("Nominal retur melebihi sisa transaksi.");
    const row=await tx.saleReturn.create({data:{id:await allocateBusinessId(tx,"saleReturn"),requestKey:input.key,requestHash:hash,saleId:sale.id,reason:input.reason.trim(),amount,requestedById:actor.id,lines:{create:selected}}});
    return row.id;
  },{timeout:20000});
}
export async function reviewSaleReturn(db:PrismaClient,actor:ReturnActor,input:{id:string;decision:string;notes:string}) {
  if(!canReviewSaleReturns(actor)) throw new SaleReturnError("Hanya admin berwenang yang dapat memutuskan retur.");
  if(!["APPROVED","REJECTED"].includes(input.decision)||input.notes.trim().length<5||input.notes.length>2000) throw new SaleReturnError("Pilih keputusan dan isi catatan admin minimal 5 karakter.");
  return db.$transaction(async tx=>{
    const initial=await tx.saleReturn.findUnique({where:{id:input.id},include:{sale:true}});
    if(!initial)throw new SaleReturnError("Pengajuan retur tidak ditemukan.");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${initial.sale.outletId+"|"+initial.sale.date.toISOString().slice(0,10)},0))`;
    const request=await tx.saleReturn.findUniqueOrThrow({where:{id:input.id},include:{lines:true,sale:{include:{lines:true,operation:true}}}});
    if(request.status!=="PENDING"){
      if(request.status===input.decision&&request.reviewedById===actor.id&&request.decisionNotes===input.notes.trim())return request.id;
      throw new SaleReturnError("Pengajuan ini sudah diputuskan admin. Muat ulang halaman.");
    }
    if(input.decision==="APPROVED"){
      const sale=request.sale,day=sale.operation;
      const affectedCrew=[day.crewId,day.trainingCrewId,day.openingCrewId].filter((v):v is string=>!!v);
      await tx.$queryRaw`SELECT id FROM employees WHERE id IN (${Prisma.join(affectedCrew)}) ORDER BY id FOR UPDATE`;
      if(sale.source!=="POS"||sale.lines.some(l=>l.stockApplied)) throw new SaleReturnError("Transaksi ini menggunakan stok terintegrasi dan perlu diperiksa pengelola sebelum retur.");
      if(!["POS","POS_MANUAL_ADD"].includes(day.salesSource)||day.salesPending)throw new SaleReturnError("Selesaikan konfirmasi sumber penjualan di Monitoring Outlet sebelum menyetujui retur.");
      const paid=await tx.payroll.findFirst({where:{status:"PAID",employeeId:{in:affectedCrew},startDate:{lte:sale.date},endDate:{gte:sale.date}},select:{id:true}});
      if(paid)throw new SaleReturnError("Tanggal pesanan sudah masuk payroll yang dibayar. Koreksi payroll terkait terlebih dahulu.");
      const {amount}=returnSelection(sale.lines,request.lines.map(l=>({lineId:l.saleLineId,quantity:l.quantity})));
      if(amount!==request.amount||amount>sale.total)throw new SaleReturnError("Rincian pesanan berubah. Periksa kembali pengajuan retur.");
      await tx.$executeRaw`SELECT apply_pos_return_lines(${request.id},${actor.id},${input.notes.trim()})`;
      await tx.saleTransaction.update({where:{id:sale.id},data:{total:{decrement:amount},received:{decrement:amount},refundedTotal:{increment:amount}}});
      await tx.outletOperation.update({where:{id:day.id},data:{salesRevision:{increment:1},...(sale.method==="TUNAI"&&day.cashReceived!==null?{cashReceived:day.cashReceived-amount}: {})}});
      await refreshDailySales(tx,day.id,actor.id,{choice:"POS",notes:`Retur ${request.id} untuk ${sale.orderNumber||sale.id}: ${input.notes.trim()}`});
    }
    await tx.saleReturn.update({where:{id:request.id},data:{status:input.decision,reviewedById:actor.id,reviewedAt:new Date(),decisionNotes:input.notes.trim()}});
    return request.id;
  },{timeout:30000});
}
