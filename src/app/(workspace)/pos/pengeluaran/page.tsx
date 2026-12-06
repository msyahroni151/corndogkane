import Link from "next/link";
import { cookies } from "next/headers";
import { requireAccess } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getPrisma } from "@/lib/db";
import { todayWib, parseCivilDate, displayDate } from "@/lib/placements";
import { posOutletCookie } from "@/lib/pos-outlet-preference";
import { rupiah } from "@/lib/money";
import { PosHistoryHeader } from "@/components/pos-history-header";
import { UiIcon } from "@/components/ui-icon";
import { hasAction } from "@/lib/permission-actions";
import { canManageOutletSales } from "@/lib/sale-authority";
import { FormDialog } from "@/components/form-dialog";
import { PosExpenseForm } from "@/components/pos-expense-form";
import { hasCashierCheckIn, cashierCaptureSelect } from "@/lib/pos-attendance";

export default async function ExpenseHistoryPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const user = await requireAccess("pos"), query = await searchParams, db = getPrisma();
  let date = todayWib(), invalidDate = false;
  if (query.date) {
    try { parseCivilDate(query.date); date = query.date; } catch { invalidDate = true; }
  }
  const preferred = (await cookies()).get(posOutletCookie(user.id))?.value;
  const canViewAll = hasPermission(user, "monitoring-outlet");
  const mayView = preferred && (canViewAll ||
    await db.saleTransaction.findFirst({ where: { outletId: preferred, source: "POS", createdById: user.id }, select: { id: true } }) ||
    await db.schedule.findFirst({ where: { outletId: preferred, employeeId: user.employeeId || "NONE" }, select: { id: true } }));
  const outlet = preferred && mayView ? await db.outlet.findUnique({ where: { id: preferred }, select: { id: true, name: true } }) : null;
  if (!outlet) return <section className="panel space-y-4 p-6"><h2 className="text-lg font-bold">Pilih outlet di POS Kasir</h2><p className="text-sm text-slate-500">Riwayat pengeluaran mengikuti outlet yang Anda pilih di POS Kasir.</p><Link href="/pos" className="button-primary">Buka POS Kasir</Link></section>;
  const entries = await db.outletOperation.findMany({ where: {
    outletId: outlet.id, date: parseCivilDate(date), expenseAmount: { gt: 0 },
    ...(!canViewAll ? { OR: [
      { crewId: user.employeeId || "NONE" }, { trainingCrewId: user.employeeId || "NONE" },
      { sales: { some: { source: "POS", createdById: user.id } } },
    ] } : {}),
  }, select: { id: true, date: true, crewName: true, expenseAmount: true, expenseNotes: true, posExpenses: { select: { id: true, description: true, amount: true, creatorName: true, createdAt: true, previousNotes: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] } }, orderBy: { date: "desc" } });
  const photos = new Set((await db.posExpense.findMany({ where: { operationId: { in: entries.map(entry => entry.id) }, photo: { not: null } }, select: { id: true } })).map(expense => expense.id));
  const total = entries.reduce((sum, entry) => sum + (entry.expenseAmount || 0), 0);
  const rows = entries.flatMap(entry => {
    const posted = entry.posExpenses.reduce((sum, expense) => sum + expense.amount, 0), legacy = Math.max(0, (entry.expenseAmount || 0) - posted);
    return [...entry.posExpenses.map(expense => ({ id: expense.id, date: entry.date, name: expense.creatorName, description: expense.description, amount: expense.amount, photo: photos.has(expense.id) })), ...(legacy ? [{ id: entry.id, date: entry.date, name: entry.crewName, description: posted ? entry.posExpenses.at(-1)?.previousNotes?.trim() || "Pengeluaran rekap sebelumnya" : entry.expenseNotes?.trim() || "Keterangan belum diisi", amount: legacy, photo: false }] : [])];
  });
  const manager = canManageOutletSales(user);
  const scheduled = !manager && date === todayWib() ? await db.schedule.findMany({ where: { outletId: outlet.id, date: parseCivilDate(date), employeeId: user.employeeId || "NONE", status: { in: ["KERJA", "OPENINGAN"] } }, select: { updatedAt: true, portalCaptures: cashierCaptureSelect, attendance: { select: { status: true, checkInMinutes: true } } } }) : [];
  const canCreate = hasAction(user, "pos", "create") && date <= todayWib() && (manager || date === todayWib() && scheduled.some(row => hasCashierCheckIn(row.attendance, row.portalCaptures, row.updatedAt)));
  return <div className="space-y-5">
    <PosHistoryHeader date={date} draft={false} live={!query.date || invalidDate} userName={user.name} outletName={outlet.name} kind="expenses" />
    {invalidDate && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Tanggal tidak valid. Menampilkan pengeluaran hari ini.</p>}
    <section aria-label="Ringkasan pengeluaran" className="panel flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6"><div className="flex items-center gap-3"><span className="rounded-2xl bg-amber-50 p-3 text-amber-700"><UiIcon name="wallet" size={22} /></span><div><h2 className="text-sm font-semibold">Total Pengeluaran</h2><p className="mt-1 text-xs text-slate-500">{outlet.name} · {displayDate(parseCivilDate(date))}</p></div></div><strong className="text-2xl text-emerald-900">{rupiah(total)}</strong></section>
    <section aria-label="Daftar pengeluaran outlet" className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 p-5"><div><h2 className="font-semibold">Riwayat Pengeluaran</h2><p className="mt-1 text-xs text-slate-500">Pengeluaran yang tercatat pada rekap operasional outlet untuk tanggal pilihan.</p></div>{canCreate && <FormDialog title="Catat Pengeluaran" trigger="+ Pengeluaran" subtitle={outlet.name + " · " + displayDate(parseCivilDate(date))} compact><PosExpenseForm outletId={outlet.id} date={date} userId={user.id} /></FormDialog>}</div>
      <div className="overflow-x-auto"><table aria-label="Riwayat pengeluaran" className="pos-history-table pos-expenses-table w-full text-left text-sm"><thead><tr>{["Tanggal", "Crew / Petugas", "Keterangan", "Nominal", "Bukti"].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead><tbody>{rows.map(entry => <tr key={entry.id}><td>{displayDate(entry.date)}</td><td>{entry.name}</td><td className="whitespace-pre-wrap">{entry.description}</td><td className="whitespace-nowrap font-bold text-emerald-900">{rupiah(entry.amount)}</td><td>{entry.photo ? <a href={`/api/pos/expenses/${encodeURIComponent(entry.id)}/photo`} target="_blank" rel="noreferrer" className="button-secondary !px-3 !py-2 !text-xs whitespace-nowrap">Lihat Foto</a> : <span className="text-xs text-slate-400">—</span>}</td></tr>)}</tbody></table></div>
      {!rows.length && <div className="grid justify-items-center gap-3 px-5 py-12 text-center text-slate-500"><UiIcon name="wallet" size={30} /><p>Belum ada pengeluaran tercatat pada tanggal ini.</p></div>}
    </section>
  </div>;
}
