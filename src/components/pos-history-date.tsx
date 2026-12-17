"use client";
import { useEffect, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export function PosHistoryDate({ date, draft, details = false, live, kind = "orders" }: { date: string; draft: boolean; details?: boolean; live: boolean; kind?: "orders" | "expenses" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    if (!live) return;
    const refreshDay = () => {
      const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
      if (today !== date) router.refresh();
    };
    const timer = setInterval(refreshDay, 30000);
    window.addEventListener("focus", refreshDay);
    return () => { clearInterval(timer); window.removeEventListener("focus", refreshDay); };
  }, [date, live, router]);
  const label = kind === "expenses" ? "Tanggal pengeluaran" : "Tanggal pesanan";
  return <label className="field"><span>{label} · WIB</span><input aria-label={label} type="date" value={date} disabled={pending} required onChange={e => {
    const value = e.target.value;
    if (!value) return;
    const query = new URLSearchParams(kind === "orders" ? params.toString() : "");
    query.set("date", value);
    query.delete("page");
    if (draft) query.set("status", "draft");
    else if (details) query.set("status", "details");
    startTransition(() => router.push((kind === "expenses" ? "/pos/pengeluaran?" : "/pos/riwayat?") + query, { scroll: false }));
  }} /><span className="text-xs font-normal text-slate-500" role="status">{pending ? kind === "expenses" ? "Memuat pengeluaran…" : "Memuat pesanan…" : live ? "Otomatis mengikuti hari ini" : "Riwayat pada tanggal pilihan"}</span></label>;
}
