"use client";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { paySettlement } from "@/app/settlement-actions";
import { todayWib } from "@/lib/placements";
import { LocalInput } from "@/components/local-input";
import { rupiah } from "@/lib/money";
import { useCloseFormDialog } from "@/components/form-dialog";
export type SettlementPaymentSource = { id: string; date: string; outlet: string; left: number; version: string };
export function SettlementPaymentForm({ review, onSaved }: { review: SettlementPaymentSource; onSaved?: () => void }) {
  const [state, action, pending] = useActionState(paySettlement, {}), [postingKey] = useState(() => crypto.randomUUID()), close = useCloseFormDialog(), router = useRouter();
  useEffect(() => { if (state.success && !pending) { onSaved?.(); if (!onSaved) close?.(); router.refresh(); } }, [state.success, pending, onSaved, close, router]);
  return <form action={action} aria-busy={pending} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
    <input type="hidden" name="reviewId" value={review.id} /><input type="hidden" name="version" value={review.version} /><input type="hidden" name="postingKey" value={postingKey} />
    <p className="text-sm font-semibold">{review.date} · {review.outlet}</p><p className="text-sm">Sisa selisih: <strong>{rupiah(review.left)}</strong></p>
    <p className="text-xs leading-5 text-slate-500">Catat uang yang sudah dibayar di luar payroll. Isi seluruh sisa jika sudah lunas. Pembayaran mengurangi saldo tanpa mengubah CASH dan REAL rekap.</p>
    <div className="grid gap-4 sm:grid-cols-2"><label className="field">Pembayaran (Rp)<input type="number" name="amount" min="1" max={review.left} step="1" defaultValue={review.left} required disabled={pending} /></label><label className="field">Tanggal pembayaran<LocalInput type="date" name="date" defaultValue={todayWib()} max={todayWib()} required disabled={pending} /></label></div>
    <label className="field">Keterangan pembayaran<textarea name="notes" required maxLength={500} placeholder="Contoh: Dibayar tunai kepada finance" disabled={pending} rows={2} /></label>
    {state.error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
    <button className="button-primary" disabled={pending}>{pending ? "Menyimpan…" : "Simpan pembayaran selisih"}</button>
  </form>;
}
