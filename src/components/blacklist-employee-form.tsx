"use client";
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { blacklistEmployee } from "@/app/employee-actions";
import { useCloseFormDialog } from "@/components/form-dialog";
import { notifySuccess } from "@/components/notification-toasts";
export function BlacklistEmployeeForm({ id, name, version }: { id: string; name: string; version: string }) {
  const [state, action, pending] = useActionState(blacklistEmployee, {});
  const close = useCloseFormDialog(), router = useRouter();
  useEffect(() => { if (state.success) { notifySuccess(state.success); close?.(); router.refresh(); } }, [state.success, close, router]);
  return <form action={action} aria-busy={pending} className="space-y-5 p-6">
    <input type="hidden" name="id" value={id} /><input type="hidden" name="version" value={version} />
    <p className="text-sm leading-6">Blacklist <strong>{name}</strong>?</p>
    <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm leading-6 text-red-800">Karyawan otomatis menjadi tidak aktif dan tidak tersedia untuk penugasan baru. Sesi login miliknya juga diakhiri.</div>
    <p className="text-xs leading-5 text-slate-500">Biodata dan riwayat jadwal, absensi, saldo, serta payroll tetap tersimpan.</p>
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="confirm" value="yes" required disabled={pending} className="mt-1" /><span>Saya konfirmasi blacklist karyawan ini.</span></label>
    {state.error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
    <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className="button-secondary" disabled={pending} onClick={() => close?.()}>Batal</button><button className="button-primary button-danger" disabled={pending}>{pending ? "Memproses…" : "Blacklist & Nonaktifkan"}</button></div>
  </form>;
}
