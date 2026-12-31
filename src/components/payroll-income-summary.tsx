import { UiIcon, type IconName } from "@/components/ui-icon";
import { rupiah } from "@/lib/money";
import { PayrollIncomePeriod } from "@/components/payroll-income-period";
import { incomeDateLabel } from "@/lib/payroll-income-period";
import type { loadUnpaidIncome } from "@/lib/payroll-income-summary";

export function PayrollIncomeSummary({ summary, today, periodError }: { summary: Awaited<ReturnType<typeof loadUnpaidIncome>>; today: string; periodError?: string | null }) {
  const { totals, from, to, errors } = summary;
  const cards: { label: string; amount: number; icon: IconName; note: string }[] = [
    { label: "Gaji Pokok", amount: totals.base, icon: "coins", note: "Termasuk upah normal dan double shift" },
    { label: "Tunjangan Jabatan", amount: totals.backup, icon: "people", note: "Tunjangan dari kehadiran yang tercatat" },
    { label: "Upah Standby", amount: totals.standby, icon: "clock", note: "Sesuai jadwal standby" },
    { label: "Bonus Omzet", amount: totals.bonus, icon: "gift", note: "Sisa bonus periode ini yang disetujui" },
    { label: "Bonus Jaga Sendiri", amount: totals.solo, icon: "people", note: "Mengikuti jadwal dan absensi gudang" },
    { label: "Upah Lembur", amount: totals.overtime, icon: "clock", note: "Lembur dari jam absen pulang" },
  ];
  return (
    <section aria-label="Rincian pendapatan belum dibayarkan" className="space-y-4">
      <PayrollIncomePeriod key={`${from}:${to}`} from={from} to={to} today={today} error={periodError} />
      <div className="overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-sm">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(270px,0.42fr)]">
        <div className="min-w-0 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800"><UiIcon name="wallet" size={22} /></span>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-700">Ringkasan Pendapatan</p>
              <h2 className="mt-1 text-lg font-semibold leading-snug tracking-tight sm:text-xl">Pendapatan Belum Dibayarkan</h2>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-900"><UiIcon name="calendar" size={14} />Periode akumulasi</span>
            <span>{incomeDateLabel(from)} – {incomeDateLabel(to)}</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600"><UiIcon name="people" size={14} /><strong className="font-semibold text-slate-800">{totals.count}</strong> karyawan</span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600"><UiIcon name="clock" size={14} /><strong className="font-semibold text-slate-800">{totals.days}</strong> hari kerja belum dibayar</span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-800"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Karyawan aktif</span>
          </div>
        </div>
        <div className="relative flex min-w-0 flex-col justify-center overflow-hidden bg-[#234b3b] p-5 text-white sm:p-6">
          <div aria-hidden="true" className="pointer-events-none absolute -top-12 -right-12 h-40 w-40 rounded-full border-[24px] border-white/5" />
          <div className="relative">
            <p className="text-xs font-medium text-emerald-100">{errors.length ? "Subtotal Pendapatan" : "Total Pendapatan"}</p>
            <p className="mt-2 break-words text-3xl font-bold leading-tight tracking-tight tabular-nums">{rupiah(totals.gross)}</p>
            <div className="mt-4 flex items-center gap-2 border-t border-white/15 pt-3 text-xs text-emerald-100"><UiIcon name="receipt" size={14} />Estimasi sebelum potongan</div>
          </div>
        </div>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(card => (
          <article key={card.label} className="panel p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xs text-slate-600">{card.label}</h3>
              <span className="rounded-xl bg-emerald-50 p-2 text-emerald-700"><UiIcon name={card.icon} size={17} /></span>
            </div>
            <p className="mt-2 text-xl font-bold tabular-nums">{rupiah(card.amount)}</p>
            <p className="mt-2 text-xs text-slate-500">{card.note}</p>
          </article>
        ))}
      </div>
      <p className="text-xs text-slate-500">Dihitung otomatis dari jadwal, absensi, tarif, dan bonus terbaru, termasuk yang belum dibuat payroll. Tanggal dalam payroll terbayar dikecualikan. Draft tidak dihitung dua kali.</p>
      {errors.length > 0 && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        <p className="font-semibold">Subtotal belum lengkap: {errors.length} karyawan memerlukan pemeriksaan data.</p>
        <ul className="mt-2 space-y-1">{errors.map(row=><li key={row.name}>{row.name}: {row.message}</li>)}</ul>
      </div>}
    </section>
  );
}
