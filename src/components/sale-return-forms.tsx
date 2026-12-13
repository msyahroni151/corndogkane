"use client";
import { useActionState, useState } from "react";
import { submitSaleReturn, decideSaleReturn } from "@/app/sale-return-actions";
import { rupiah } from "@/lib/money";
import type { FormState } from "@/lib/form-state";
type Line={id:string;name:string;quantity:number;price:number};
function Feedback({state}:{state:FormState}){return state.error?<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{state.error}</p>:state.success?<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{state.success}</p>:null;}
export function SaleReturnForm({saleId,orderNumber,requestKey,lines}:{saleId:string;orderNumber:string;requestKey:string;lines:Line[]}){
 const [state,action,pending]=useActionState(submitSaleReturn,{} as FormState),[quantities,setQuantities]=useState<Record<string,number>>({});
 const amount=lines.reduce((n,l)=>n+(quantities[l.id]||0)*l.price,0);
 return <form action={action} className="space-y-5 p-5">
  <input type="hidden" name="saleId" value={saleId}/><input type="hidden" name="requestKey" value={requestKey}/>
  <fieldset disabled={pending||!!state.success} className="space-y-4">
   <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-slate-500">ID pesanan</p><p className="font-bold">{orderNumber}</p></div><button type="button" className="button-secondary" onClick={()=>setQuantities(Object.fromEntries(lines.map(l=>[l.id,l.quantity])))}>Retur semua item</button></div>
   <p className="text-sm text-slate-500">Isi jumlah item yang akan diretur. Biarkan 0 untuk item yang tetap dibeli.</p>
   <div className="space-y-2">{lines.map(line=><div key={line.id} className="flex items-center gap-4 rounded-xl border border-slate-200 p-3"><input type="hidden" name="lineId" value={line.id}/><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{line.name}</p><p className="text-xs text-slate-500">Sisa {line.quantity} item · {rupiah(line.price)} / item</p></div><label className="field w-24 shrink-0 text-xs">Jumlah retur<input aria-label={`Jumlah retur ${line.name}`} name={"quantity:"+line.id} type="number" min={0} max={line.quantity} step={1} value={quantities[line.id]||0} onChange={e=>setQuantities(q=>({...q,[line.id]:Number(e.target.value)}))}/></label></div>)}</div>
   <label className="field">Alasan retur / koreksi<textarea name="reason" required minLength={5} maxLength={2000} rows={3} placeholder="Jelaskan kesalahan input atau alasan retur…"/></label>
   <div className="flex items-center justify-between rounded-xl bg-amber-50 p-4 text-amber-950"><span className="text-sm">Nominal pengajuan</span><strong>{rupiah(amount)}</strong></div>
   <p className="text-xs text-slate-500">Pengajuan diperiksa admin. Omzet dan pembayaran baru dikurangi setelah disetujui. Untuk mengganti produk, catat pesanan penggantinya di POS.</p>
   <button className="button-primary w-full" disabled={amount<=0||pending}>{pending?"Mengirim…":"Ajukan retur ke admin"}</button>
  </fieldset><Feedback state={state}/>
 </form>;
}
export function SaleReturnDecision({id,amount}:{id:string;amount:number}){
 const [state,action,pending]=useActionState(decideSaleReturn,{} as FormState);
 return <form action={action} className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4"><input type="hidden" name="id" value={id}/><fieldset disabled={pending||!!state.success} className="space-y-4"><p className="text-sm">Jika disetujui, kurangi pembayaran dan omzet sebesar <strong>{rupiah(amount)}</strong>. Proses ini mencatat koreksi di aplikasi; pengembalian uang kepada pelanggan dilakukan kasir/admin.</p><label className="field">Keputusan<select name="decision" required defaultValue=""><option value="" disabled>Pilih keputusan</option><option value="APPROVED">Setujui retur</option><option value="REJECTED">Tolak retur</option></select></label><label className="field">Catatan keputusan<textarea name="notes" required minLength={5} maxLength={2000} rows={2}/></label><button className="button-primary">{pending?"Menyimpan…":"Simpan keputusan"}</button></fieldset><Feedback state={state}/></form>;
}
export function CopyOrderNumber({value}:{value:string}){
 const [copied,setCopied]=useState(false);
 return <button type="button" className="text-xs font-medium text-emerald-700 underline" onClick={async()=>{try{await navigator.clipboard.writeText(value);setCopied(true);}catch{setCopied(false);}}}>{copied?"Tersalin":"Salin ID"}</button>;
}
