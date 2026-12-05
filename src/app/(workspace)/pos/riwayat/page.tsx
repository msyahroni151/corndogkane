import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { hasAction } from "@/lib/permission-actions";
import { getPrisma } from "@/lib/db";
import { todayWib, parseCivilDate } from "@/lib/placements";
import { rupiah } from "@/lib/money";
import { PosOpenTransactions } from "@/components/pos-open-transactions";
import { PosHistorySummary } from "@/components/pos-history-summary";
import { PosHistoryHeader } from "@/components/pos-history-header";
import { loadPosCatalog } from "@/lib/pos-catalog";
import { UiIcon } from "@/components/ui-icon";

export default async function OrderHistoryPage({ searchParams }: { searchParams: Promise<{ date?: string; status?: string; page?: string }> }) {
  const user = await requireAccess("pos");
  const query = await searchParams;
  const draft = query.status === "draft";
  let date = todayWib(), invalidDate = false;
  if (query.date) {
    try { parseCivilDate(query.date); date = query.date; } catch { invalidDate = true; }
  }
  const db = getPrisma();
  const where = { date: parseCivilDate(date), source: "POS", ...(!hasPermission(user, "monitoring-outlet") ? { createdById: user.id } : {}) };
  const [count, channels, operations, saleOutlets] = await Promise.all([
    db.saleTransaction.count({ where }),
    db.saleTransaction.groupBy({ by: ["method"], where, _sum: { total: true } }),
    db.outletOperation.findMany({ where: {
      date: parseCivilDate(date),
      ...(!hasPermission(user, "monitoring-outlet") ? { OR: [
        { crewId: user.employeeId || "NONE" },
        { trainingCrewId: user.employeeId || "NONE" },
        { sales: { some: { source: "POS", createdById: user.id } } },
      ] } : {}),
    }, select: { outletId: true, expenseAmount: true } }),
    db.saleTransaction.findMany({ where, distinct: ["outletId"], select: { outletId: true } }),
  ]);
  const channelTotal = (method: string) => channels.find(row => row.method === method)?._sum.total || 0;
  const gross = channels.reduce((sum, row) => sum + (row._sum.total || 0), 0);
  const expenseTotal = operations.reduce((sum, row) => sum + (row.expenseAmount || 0), 0);
  const outletCount = new Set([...operations.map(row => row.outletId), ...saleOutlets.map(row => row.outletId)]).size;
  const openingCash = outletCount * 100000;
  const pages = Math.max(1, Math.ceil(count / 20));
  const page = Math.min(pages, Math.max(1, Number.isSafeInteger(Number(query.page)) ? Number(query.page) : 1));
  const sales = draft ? [] : await db.saleTransaction.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20, skip: (page - 1) * 20, select: {
    id: true, createdAt: true, cashierName: true, crewName: true, method: true, total: true, received: true,
    outlet: { select: { name: true } }, lines: { select: { id: true, productName: true, quantity: true, unitPrice: true, total: true }, orderBy: { id: "asc" } },
  } });
  const href = (isDraft: boolean, n = 1) => {
    const params = new URLSearchParams();
    if (query.date && !invalidDate) params.set("date", date);
    if (isDraft) params.set("status", "draft");
    if (n > 1) params.set("page", String(n));
    return "/pos/riwayat" + (params.size ? "?" + params : "");
  };
  return <div className="space-y-5">
    <PosHistoryHeader date={date} draft={draft} live={!query.date || invalidDate} userName={user.name} />
    {invalidDate && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Tanggal tidak valid. Menampilkan pesanan hari ini.</p>}
    <nav aria-label="Status pesanan" className="flex gap-2 border-b border-slate-200">
      <Link href={href(false)} aria-current={!draft ? "page" : undefined} className={`px-4 py-3 text-sm font-semibold ${!draft ? "border-b-2 border-emerald-700 text-emerald-800" : "text-slate-500"}`}>Transaksi Selesai <span className="ml-1 rounded bg-emerald-50 px-2 py-0.5 text-xs">{count}</span></Link>
      <Link href={href(true)} aria-current={draft ? "page" : undefined} className={`px-4 py-3 text-sm font-semibold ${draft ? "border-b-2 border-emerald-700 text-emerald-800" : "text-slate-500"}`}>Draft</Link>
    </nav>
    {draft ? <PosOpenTransactions userId={user.id} date={date} canResume={hasAction(user, "pos", "create")} catalog={await loadPosCatalog(db)} /> : <>
      <PosHistorySummary key={date} totals={{ gross, cash: channelTotal("TUNAI"), qris: channelTotal("QRIS"), shopee: channelTotal("Shopee Food"), grab: channelTotal("Grab Food"), gofood: channelTotal("GoFood"), expenses: expenseTotal, opening: openingCash, outlets: outletCount }} />
      <p className="text-xs text-slate-500">{count} pesanan · {user.permissions.includes("monitoring-outlet") ? "Seluruh kasir" : "Transaksi Anda"} · Total dihitung dari seluruh halaman pada tanggal pilihan.</p>
      <section aria-label="Daftar transaksi selesai" className="space-y-3">
        {sales.map(sale => <article key={sale.id} className="panel p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Selesai</span><h3 className="mt-3 font-semibold">{sale.outlet.name}</h3><p className="mt-1 break-all text-xs text-slate-500">{sale.id}</p><p className="mt-2 text-xs text-slate-500">{sale.createdAt.toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} WIB · {sale.method} · Kasir: {sale.cashierName}</p></div><strong className="text-lg text-emerald-900">{rupiah(sale.total)}</strong></div>
          <details className="mt-4 border-t border-slate-100 pt-3"><summary className="cursor-pointer text-sm font-semibold text-emerald-800">Rincian pesanan</summary><ul className="mt-4 space-y-3">{sale.lines.map(line => <li key={line.id} className="flex justify-between gap-4 text-sm"><span>{line.quantity} × {line.productName}<small className="mt-1 block text-slate-500">{rupiah(line.unitPrice)} / item</small></span><strong className="shrink-0">{rupiah(line.total)}</strong></li>)}</ul><p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500">Crew: {sale.crewName} · Diterima: {rupiah(sale.received)}{sale.method === "TUNAI" ? " · Kembalian: " + rupiah(Math.max(0, sale.received - sale.total)) : ""}</p></details>
        </article>)}
        {!sales.length && <div className="panel grid justify-items-center gap-3 px-5 py-12 text-center text-slate-500"><UiIcon name="receipt" size={30} /><p>Belum ada transaksi selesai pada tanggal ini.</p><Link href="/pos" className="button-secondary mt-2">Buka POS Kasir</Link></div>}
      </section>
      {pages > 1 && <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500"><span>Halaman {page} dari {pages} · {count} pesanan</span><div className="flex gap-2">{page > 1 && <Link className="button-secondary" href={href(false, page - 1)}>Sebelumnya</Link>}{page < pages && <Link className="button-secondary" href={href(false, page + 1)}>Berikutnya</Link>}</div></div>}
    </>}
  </div>;
}
