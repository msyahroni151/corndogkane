"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

export function PosPaymentFilter({ value }: { value: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  return <label className="flex flex-wrap items-center gap-3 text-sm" aria-busy={pending}>
    <span className="font-medium">Pembayaran</span>
    <select aria-label="Filter pembayaran" value={value} disabled={pending}
      className="rounded-lg border border-slate-200 bg-white px-3 py-2"
      onChange={event => {
        const query = new URLSearchParams(params.toString());
        if (event.target.value) query.set("payment", event.target.value);
        else query.delete("payment");
        query.delete("page");
        startTransition(() => router.push("/pos/riwayat" + (query.size ? "?" + query : ""), { scroll: false }));
      }}>
      <option value="">Semua pembayaran</option>
      <option value="cash">Tunai</option>
      <option value="qris">QRIS</option>
      <option value="online">Online Food</option>
      <option value="shopee">ShopeeFood</option>
      <option value="grab">GrabFood</option>
      <option value="gofood">GoFood</option>
    </select>
    {pending && <span role="status" className="text-xs text-slate-500">Memuat pesanan…</span>}
  </label>;
}
