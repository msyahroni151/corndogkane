import { UiIcon } from "@/components/ui-icon";
import type { posProductTotals } from "@/lib/pos-product-totals";

const number = (value: number) => value.toLocaleString("id-ID");
export function PosProductSummary({ totals, compact = false }: { totals: ReturnType<typeof posProductTotals>; compact?: boolean }) {
  const breakdown = (title: string, description: string, rows: { label: string; quantity: number }[]) => <section aria-label={title} className="panel min-w-0 overflow-hidden">
    <header className="border-b border-slate-100 p-5"><h2 className="font-bold">{title}</h2><p className="mt-1 text-xs leading-5 text-slate-500">{description}</p></header>
    <dl className="divide-y divide-slate-100 px-5">{rows.map(row => <div key={row.label} className="flex items-center justify-between gap-4 py-3.5"><dt className="min-w-0 break-words text-sm text-slate-600">{row.label}</dt><dd className="shrink-0 text-sm font-bold tabular-nums text-emerald-900">{number(row.quantity)} <span className="font-normal text-slate-400">pcs</span></dd></div>)}</dl>
  </section>;
  const details = <><div className="grid gap-5 md:grid-cols-2">{breakdown("Rincian Balutan", "Total pcs untuk setiap jenis balutan.", totals.coatings)}{breakdown("Rincian Topping", "Total pcs untuk setiap jenis topping.", totals.toppings)}</div>{breakdown("Rasa Topping Manis", "Rincian rasa dari total topping Manis di atas.", totals.flavors)}</>;
  return <section aria-label="Rincian produk terjual" className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">{compact ? "Rincian Produk Terjual" : "Rincian Transaksi"}</h2><p className="mt-1 text-xs text-slate-500">{compact ? "Dari transaksi POS + tambahan manual pada outlet dan tanggal ini." : "Jumlah produk dari seluruh transaksi selesai pada tanggal dan outlet pilihan."}</p></div><span className="rounded-full bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800">Total {number(totals.total)} pcs</span></div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{totals.families.map(family => <article aria-label={family.label} key={family.key} className="panel min-w-0 p-4 sm:p-5"><div className="mb-3 flex items-start justify-between gap-2"><h3 className="text-xs leading-5 text-slate-500">{family.label}</h3><span className="shrink-0 rounded-xl bg-emerald-50 p-2 text-emerald-700"><UiIcon name="box" size={17} /></span></div><p className="text-2xl font-bold tabular-nums text-emerald-950">{number(family.quantity)} <span className="text-xs font-normal text-slate-400">pcs</span></p></article>)}</div>
    {!totals.total && <p className="rounded-xl border border-dashed border-slate-200 bg-white p-5 text-center text-sm text-slate-500">Belum ada produk terjual pada tanggal ini.</p>}
    {compact ? <details className="rounded-xl border border-emerald-100 bg-emerald-50/30 p-4"><summary className="cursor-pointer text-sm font-semibold text-emerald-800">Rincian balutan, topping, dan rasa manis</summary><div className="mt-4 space-y-4">{details}</div></details> : details}
    <p className="text-xs leading-5 text-slate-500">Satu produk dihitung satu kali pada jenis produk, balutan, dan topping masing-masing. Rasa manis merupakan rincian dari topping Manis, sehingga tidak ditambahkan lagi ke total produk. Data lama mengikuti nama menu yang tersimpan; pilihan yang tidak dapat dikenali ditampilkan sebagai Belum tercatat.</p>
  </section>;
}
