import { WarehousePayrollDetail } from "@/components/warehouse-payroll-detail";
import type { Payroll } from "@/generated/prisma/client";
import { readPayrollNotes } from "@/lib/payroll-record-notes";
import { rupiah } from "@/lib/money";
import { dateToDisplay, APP_TIME_ZONE } from "@/lib/local-date";
import type { PayLine } from "@/lib/payroll";

export function PayrollRecordDetail({ payroll, warehouse = false }: { payroll: Payroll; warehouse?: boolean }) {
  const record = readPayrollNotes(payroll.notes);
  const start = payroll.startDate.toISOString().slice(0, 10);
  const end = payroll.endDate.toISOString().slice(0, 10);
  const references = (Array.isArray(payroll.details) ? payroll.details as unknown as PayLine[] : []).filter(line => line.latenessReference && line.date >= start && line.date <= end);
  return <div className="payroll-record-detail space-y-5 p-4">
    <header><h2 className="text-lg font-semibold">Catatan & rincian payroll</h2><p>{payroll.id} · {payroll.employeeName}</p><p className="text-sm text-slate-500">{dateToDisplay(start)} – {dateToDisplay(end)}</p></header>
    {(warehouse || (Array.isArray(payroll.details) && (payroll.details as unknown as PayLine[]).some(line => line.warehouseDetail))) && <WarehousePayrollDetail payroll={payroll} />}
    <section><h3 className="font-semibold">Catatan HR · Proses payroll</h3>
      {record.notes && <p className="whitespace-pre-wrap break-words">{record.notes}</p>}
      {record.decisions?.map((entry, i) => <article key={i} className="mt-3 rounded-xl border border-slate-200 p-4"><p className="text-xs text-slate-500">{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: APP_TIME_ZONE }).format(new Date(entry.at))} · {entry.by} · {entry.decision === "PAID" ? "Pembayaran dicatat" : entry.decision === "DRAFT" ? "Draft dihitung ulang" : "Draft dibatalkan"}</p><p className="mt-2 whitespace-pre-wrap break-words">{entry.note || "Tanpa catatan tambahan."}</p></article>)}
      {!record.notes && !record.decisions?.length && <p className="text-sm text-slate-500">Belum ada catatan proses payroll.</p>}
    </section>
    <section><h3 className="font-semibold">Catatan HR · Absensi & denda telat</h3>
      {references.map((line, i) => <article key={i} className="mt-3 rounded-xl border border-slate-200 p-4"><p className="font-semibold">{dateToDisplay(line.date)} · {line.outlet}</p><p className="mt-2 whitespace-pre-wrap break-words">{line.latenessReference?.replace(/Koreksi absensi disetujui HR: Koreksi absensi HR:/g, "Koreksi absensi disetujui HR:").replace(/(Alasan telat disetujui HR)\s+\[c[a-z0-9]{20,}\]/g, "$1")}</p><p className="mt-2 text-sm">Denda tercatat: {rupiah(line.fine)}</p></article>)}
      {!references.length && <p className="text-sm text-slate-500">Tidak ada catatan absensi pada periode ini.</p>}
    </section>
    <section><h3 className="font-semibold">Rincian kasbon & selisih setoran</h3>
      <p className="mb-3 text-xs text-slate-500">Saldo diarsipkan saat draft dibuat. Sisa menunjukkan saldo setelah potongan payroll ini; pada draft, potongan belum dibukukan.</p>
      {record.balances ? record.balances.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Jenis / ID", "Tanggal", "Saldo awal", "Potongan", "Sisa"].map(label => <th className="p-2" key={label}>{label}</th>)}</tr></thead><tbody>{record.balances.map(row => <tr key={row.category + row.id}><td className="p-2">{row.category}<br />{row.id}</td><td className="p-2">{row.date}</td><td className="p-2 whitespace-nowrap">{rupiah(row.before)}</td><td className="p-2 whitespace-nowrap">{rupiah(row.deduction)}</td><td className="p-2 whitespace-nowrap">{rupiah(row.remaining)}</td></tr>)}</tbody></table></div> : <p>Tidak ada sisa kasbon atau selisih setoran saat draft dibuat.</p> : <p className="text-sm text-slate-500">Arsip rincian saldo belum tersedia untuk payroll lama. Potongan kasbon: {rupiah(payroll.loanDeduction)}; selisih setoran: {rupiah(payroll.settlementDeduction)}.</p>}
    </section>
  </div>;
}
