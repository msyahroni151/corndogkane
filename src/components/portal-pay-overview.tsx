import Link from "next/link";
import Form from "next/form";
import { UiIcon } from "@/components/ui-icon";
import { rupiah } from "@/lib/money";
import { displayDate } from "@/lib/placements";
import type { loadPortalPayEstimate } from "@/lib/portal-pay-estimate";
type Estimate = Awaited<ReturnType<typeof loadPortalPayEstimate>>;
type Paid = { id: string; startDate: Date; endDate: Date; netPay: number; paidAt: Date | null };
const date = (value: Date) => displayDate(value);
export function PortalEstimateCard({ estimate, href }: { estimate: Estimate; href: string }) {
  return <Link href={href} className="panel portal-stat portal-stat--pay block p-5" aria-label="Lihat estimasi gaji periode berjalan">
    <div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold">Estimasi gaji berjalan</p><UiIcon name="coins" size={19} /></div>
    <p className="mt-5 text-2xl font-bold tracking-tight">{estimate.value ? rupiah(estimate.value.net) : "Belum dapat dihitung"}</p>
    <p className="mt-2 text-xs opacity-80">{date(new Date(estimate.from))} – {date(new Date(estimate.to))}</p>
    <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/20 pt-3 text-xs"><span>Bonus omset {estimate.value ? rupiah(estimate.value.bonus) : "belum tersedia"}</span><UiIcon name="arrow" size={15} /></div>
  </Link>;
}
export function PortalPayOverview({ estimate, payrolls, selectedPeriod, historyPage, previewEmployee }: { estimate: Estimate; payrolls: Paid[]; selectedPeriod?: string; historyPage?: string; previewEmployee?: string }) {
  const key = (p: Paid) => p.startDate.toISOString().slice(0, 10) + ":" + p.endDate.toISOString().slice(0, 10);
  const periods = [...new Map(payrolls.map(p => [key(p), p])).entries()];
  const selected = periods.some(([value]) => value === selectedPeriod) ? selectedPeriod! : "ALL";
  const filtered = selected === "ALL" ? payrolls : payrolls.filter(p => key(p) === selected);
  const pages = Math.max(1, Math.ceil(filtered.length / 5)), page = Math.min(pages, Math.max(1, Math.floor(Number(historyPage)) || 1));
  const href = (n: number) => { const q = new URLSearchParams(); if (previewEmployee) q.set("employee", previewEmployee); if (selected !== "ALL") q.set("payPeriod", selected); if (n > 1) q.set("historyPage", String(n)); return "/portal-karyawan/gaji" + (q.size ? "?" + q : ""); };
  const v = estimate.value;
  const rows: [string, number][] = v ? [["Upah dasar", v.base], ...(v.leader ? [["Tunjangan jabatan", v.allowance], ["Upah standby", v.standby]] as [string, number][] : []), ...(v.solo ? [["Bonus jaga sendiri", v.solo] as [string, number]] : []), ["Bonus omset belum dibayarkan", v.bonus], ["Total pendapatan", v.gross], ["Perkiraan potongan kasbon", v.loan], ["Denda telat belum dipotong", v.late], ["Selisih setoran", v.settlement]] : [];
  return <div className="space-y-6">
    <section className="panel overflow-hidden" aria-label="Estimasi gaji periode berjalan">
      <div className="portal-pay-banner"><div><span className="portal-eyebrow">Periode berjalan · estimasi</span><h2 className="mt-2 text-lg font-semibold">{date(new Date(estimate.from))} – {date(new Date(estimate.to))}</h2><p className="mt-2 text-sm opacity-80">Bertambah mengikuti absensi dan bonus omset yang tercatat.</p></div><div className="sm:text-right"><p className="text-xs opacity-80">Estimasi gaji bersih</p><p className="mt-2 text-3xl font-bold tracking-tight">{v ? rupiah(v.net) : "Belum tersedia"}</p><p className="mt-2 text-xs opacity-80">{v ? `${v.days} hari hadir · ${v.units} unit dibayar` : "Data perhitungan belum lengkap"}</p></div></div>
      {v ? <dl className="grid gap-x-10 px-5 py-4 sm:grid-cols-2 sm:px-6">{rows.map(([label, amount]) => <div key={label} className="flex items-center justify-between gap-4 border-b border-slate-100 py-3 text-sm"><dt className="text-slate-500">{label}</dt><dd className="shrink-0 font-semibold">{rupiah(amount)}</dd></div>)}</dl> : <p className="px-6 py-5 text-sm text-amber-800">{estimate.error}</p>}
      <p className="px-5 pb-5 text-xs leading-relaxed text-slate-500 sm:px-6">Estimasi bulan ini sampai hari ini. Hari yang sudah masuk payroll dibayar tidak dihitung lagi. Bonus sudah dikurangi pencairan; nominal akhir dan potongan mengikuti payroll yang dikonfirmasi HR.</p>
    </section>
    <section className="panel overflow-hidden" aria-label="Histori gaji sudah dibayar">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 p-5 sm:p-6"><div><h2 className="text-lg font-bold">Histori gaji sudah dibayar</h2><p className="mt-1 text-xs text-slate-500">Pembayaran yang sudah tercatat beserta slip dan rinciannya.</p></div><Form action="" prefetch={false} scroll={false} className="flex max-w-full flex-wrap items-end gap-2">{previewEmployee && <input type="hidden" name="employee" value={previewEmployee} />}<label className="field min-w-0"><span className="text-xs">Periode gaji</span><select name="payPeriod" defaultValue={selected} aria-label="Periode gaji"><option value="ALL">Semua periode</option>{periods.map(([value, p]) => <option key={value} value={value}>{date(p.startDate)} – {date(p.endDate)}</option>)}</select></label><button className="button-secondary">Tampilkan</button></Form></div>
      <div className="divide-y divide-slate-100">{filtered.slice((page - 1) * 5, page * 5).map(p => <article key={p.id} className="portal-paid-row"><div className="flex min-w-0 items-center gap-3"><span className="hidden rounded-2xl bg-emerald-50 p-3 text-emerald-800 sm:block"><UiIcon name="receipt" size={20} /></span><div><span className="inline-flex rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800">Sudah dibayar</span><h3 className="mt-2 text-sm font-semibold">{date(p.startDate)} – {date(p.endDate)}</h3><p className="mt-1 text-xs text-slate-500">{p.id}{p.paidAt ? " · Dibayar " + p.paidAt.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" }) : ""}</p></div></div><div className="flex flex-wrap items-center justify-between gap-3 sm:flex-nowrap sm:justify-end"><strong className="text-lg">{rupiah(p.netPay)}</strong><Link href={`/payroll/slip/${encodeURIComponent(p.id)}?from=portal`} prefetch={false} className="button-secondary whitespace-nowrap">Lihat slip &amp; rincian</Link></div></article>)}{!filtered.length && <div className="px-5 py-12 text-center"><span className="flex justify-center text-slate-300"><UiIcon name="receipt" size={30} /></span><p className="mt-3 font-semibold">Belum ada gaji dibayar</p><p className="mt-2 text-sm text-slate-500">Slip akan muncul setelah pembayaran payroll dicatat.</p></div>}</div>
      {pages > 1 && <div className="flex items-center justify-between border-t border-slate-100 p-5 text-xs text-slate-500"><span>Halaman {page} dari {pages} · {filtered.length} pembayaran</span><div className="flex gap-2">{page > 1 && <Link className="button-secondary" href={href(page - 1)}>Sebelumnya</Link>}{page < pages && <Link className="button-secondary" href={href(page + 1)}>Berikutnya</Link>}</div></div>}
    </section>
  </div>;
}
