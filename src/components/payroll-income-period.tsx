"use client";

import { useState } from "react";
import Link from "next/link";
import { UiIcon } from "@/components/ui-icon";
import { incomeDateLabel } from "@/lib/payroll-income-period";

export function PayrollIncomePeriod({ from, to, today, error }: { from: string; to: string; today: string; error?: string | null }) {
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  return (
    <form action="/payroll" method="get" aria-label="Filter periode akumulasi" className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="inline-flex items-center gap-2 text-xs font-medium text-emerald-900"><UiIcon name="calendar" size={16} />Filter periode akumulasi</p>
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
        <label className="relative flex h-11 min-w-0 flex-[1_1_100%] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-100 sm:w-[200px] sm:flex-none">
          <span className="sr-only">Tanggal mulai</span>
          <span aria-hidden="true">{incomeDateLabel(start)}</span><UiIcon name="calendar" size={15} />
          <input type="date" aria-label="Tanggal mulai" name="incomeFrom" value={start} max={end || today} required onChange={event => setStart(event.target.value)} onClick={event => { try { event.currentTarget.showPicker?.(); } catch { /* Native calendar remains available when a browser restricts showPicker. */ } }} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
        <span aria-hidden="true" className="hidden text-xs text-slate-400 sm:inline">–</span>
        <label className="relative flex h-11 min-w-0 flex-[1_1_100%] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-100 sm:w-[200px] sm:flex-none">
          <span className="sr-only">Tanggal selesai</span>
          <span aria-hidden="true">{incomeDateLabel(end)}</span><UiIcon name="calendar" size={15} />
          <input type="date" aria-label="Tanggal selesai" name="incomeTo" value={end} min={start} max={today} required onChange={event => setEnd(event.target.value)} onClick={event => { try { event.currentTarget.showPicker?.(); } catch { /* Native calendar remains available when a browser restricts showPicker. */ } }} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
        <button type="submit" className="button-primary shrink-0">Terapkan</button>
        <Link href="/payroll" prefetch={false} className="shrink-0 px-2 py-3 text-xs text-slate-500 hover:text-emerald-800">Reset</Link>
      </div>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error} Menampilkan periode awal.</p>}
    </form>
  );
}
