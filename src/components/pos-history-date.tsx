"use client";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";

export function PosHistoryDate({ date, draft, live }: { date: string; draft: boolean; live: boolean }) {
  const router = useRouter();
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
  return <label className="field"><span>Tanggal pesanan · WIB</span><input aria-label="Tanggal pesanan" type="date" value={date} disabled={pending} required onChange={e => {
    const value = e.target.value;
    if (!value) return;
    const query = new URLSearchParams({ date: value });
    if (draft) query.set("status", "draft");
    startTransition(() => router.push("/pos/riwayat?" + query, { scroll: false }));
  }} /><span className="text-xs font-normal text-slate-500" role="status">{pending ? "Memuat pesanan…" : live ? "Otomatis mengikuti hari ini" : "Riwayat pada tanggal pilihan"}</span></label>;
}
