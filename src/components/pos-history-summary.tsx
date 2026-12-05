"use client";
import { useState } from "react";
import { UiIcon, type IconName } from "@/components/ui-icon";
import { rupiah } from "@/lib/money";

type Totals = { gross: number; cash: number; qris: number; shopee: number; grab: number; gofood: number; expenses: number; opening: number; outlets: number };
export function PosHistorySummary({ totals }: { totals: Totals }) {
  const [channel, setChannel] = useState("all");
  const online = [
    { key: "all", label: "Online Food", amount: totals.shopee + totals.grab + totals.gofood },
    { key: "shopee", label: "ShopeeFood", amount: totals.shopee },
    { key: "grab", label: "GrabFood", amount: totals.grab },
    { key: "gofood", label: "GoFood", amount: totals.gofood },
  ];
  const selected = online.find(item => item.key === channel)!;
  const cards: { label: string; amount: number; note: string; icon: IconName; tone: string; online?: boolean }[] = [
    { label: "Total Omzet", amount: totals.gross, note: "Seluruh transaksi POS selesai", icon: "coins", tone: "bg-emerald-50 text-emerald-700" },
    { label: "Total Tunai", amount: totals.cash, note: "Penjualan dibayar tunai", icon: "wallet", tone: "bg-green-50 text-green-700" },
    { label: "Total Qris", amount: totals.qris, note: "Penjualan dibayar QRIS", icon: "receipt", tone: "bg-blue-50 text-blue-700" },
    { label: "Online Food", amount: selected.amount, note: channel === "all" ? "Gabungan ShopeeFood, GrabFood, dan GoFood" : "Penjualan melalui " + selected.label, icon: "cart", tone: "bg-orange-50 text-orange-700", online: true },
    { label: "Total Pengeluaran", amount: totals.expenses, note: "Dari rekap operasional outlet", icon: "receipt", tone: "bg-amber-50 text-amber-700" },
    { label: "Wajib Setor", amount: totals.cash + totals.opening - totals.expenses, note: `Tunai + modal ${rupiah(totals.opening)} (${totals.outlets} outlet) − pengeluaran`, icon: "wallet", tone: "bg-teal-50 text-teal-700" },
  ];
  return <section aria-label="Ringkasan pesanan" className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
    {cards.map(card => <article key={card.label} aria-label={card.label} className="panel min-w-0 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        {card.online ? <select aria-label="Kanal Online Food" value={channel} onChange={e => setChannel(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-orange-100 bg-orange-50 px-2 py-1.5 text-xs font-medium text-orange-800">{online.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select> : <h2 className="text-xs font-medium leading-relaxed text-slate-500">{card.label}</h2>}
        {!card.online && <span className={`rounded-xl p-2 ${card.tone}`}><UiIcon name={card.icon} size={17} /></span>}
      </div>
      <p className="mt-3 break-words text-lg font-bold sm:text-xl">{rupiah(card.amount)}</p>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{card.note}</p>
    </article>)}
  </section>;
}
