import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { hasAction } from "@/lib/permission-actions";
import { getPrisma } from "@/lib/db";
import { todayWib, parseCivilDate } from "@/lib/placements";
import { rupiah } from "@/lib/money";
import { PosOpenTransactions } from "@/components/pos-open-transactions";
import { PosProductSummary } from "@/components/pos-product-summary";
import { posProductTotals } from "@/lib/pos-product-totals";
import { PosHistorySummary } from "@/components/pos-history-summary";
import { PosHistoryHeader } from "@/components/pos-history-header";
import { loadPosCatalog } from "@/lib/pos-catalog";
import { UiIcon } from "@/components/ui-icon";
import { cookies } from "next/headers";
import { posOutletCookie } from "@/lib/pos-outlet-preference";
import { customizationLabels, readStoredCustomization } from "@/lib/pos-customization";

export default async function OrderHistoryPage({ searchParams }: { searchParams: Promise<{ date?: string; status?: string; page?: string }> }) {
  const user = await requireAccess("pos");
  const query = await searchParams;
  const draft = query.status === "draft";
  const details = query.status === "details";
  let date = todayWib(), invalidDate = false;
  if (query.date) {
    try { parseCivilDate(query.date); date = query.date; } catch { invalidDate = true; }
  }
  const db = getPrisma();
  const preferredOutlet = (await cookies()).get(posOutletCookie(user.id))?.value;
  const mayViewOutlet = preferredOutlet && (hasPermission(user, "monitoring-outlet") ||
    await db.saleTransaction.findFirst({ where: { outletId: preferredOutlet, source: "POS", createdById: user.id }, select: { id: true } }) ||
    await db.schedule.findFirst({ where: { outletId: preferredOutlet, employeeId: user.employeeId || "NONE" }, select: { id: true } }));
  const outlet = preferredOutlet && mayViewOutlet ? await db.outlet.findUnique({ where: { id: preferredOutlet }, select: { id: true, name: true } }) : null;
  if (!outlet) return <section className="panel space-y-4 p-6"><h2 className="text-lg font-bold">Pilih outlet di POS Kasir</h2><p className="text-sm text-slate-500">Riwayat transaksi mengikuti outlet yang Anda pilih di POS Kasir.</p><Link className="button-primary" href="/pos">Buka POS Kasir</Link></section>;
  const where = { outletId: outlet.id, date: parseCivilDate(date), source: "POS", ...(!hasPermission(user, "monitoring-outlet") ? { createdById: user.id } : {}) };
  const [count, channels, operations, saleOutlets] = await Promise.all([
    db.saleTransaction.count({ where }),
    db.saleTransaction.groupBy({ by: ["method"], where, _sum: { total: true } }),
    db.outletOperation.findMany({ where: {
      date: parseCivilDate(date),
      outletId: outlet.id,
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
  const productGroups = details ? await db.saleLine.groupBy({ by: ["productName", "customization"], where: { sale: where }, _sum: { quantity: true } }) : [];
  const productTotals = posProductTotals(productGroups.map(line => ({ productName: line.productName, quantity: line._sum.quantity || 0, customization: line.customization })));
  const sales = draft || details ? [] : await db.saleTransaction.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20, skip: (page - 1) * 20, select: {
    id: true, createdAt: true, cashierName: true, crewName: true, method: true, total: true, received: true,
    outlet: { select: { name: true } }, lines: { select: { id: true, productName: true, quantity: true, unitPrice: true, total: true, customization: true }, orderBy: { id: "asc" } },
  } });
  const href = (view: "completed" | "details" | "draft", n = 1) => {
    const params = new URLSearchParams();
    if (query.date && !invalidDate) params.set("date", date);
    if (view !== "completed") params.set("status", view);
    if (n > 1) params.set("page", String(n));
    return "/pos/riwayat" + (params.size ? "?" + params : "");
  };
  return <div className="space-y-5">
    <PosHistoryHeader date={date} draft={draft} details={details} live={!query.date || invalidDate} userName={user.name} outletName={outlet.name} />
    {invalidDate && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Tanggal tidak valid. Menampilkan pesanan hari ini.</p>}
    <nav aria-label="Status pesanan" className="flex gap-1 overflow-x-auto border-b border-slate-200">
      <Link href={href("completed")} aria-current={!draft && !details ? "page" : undefined} className={`shrink-0 whitespace-nowrap px-3 py-3 text-sm font-semibold ${!draft && !details ? "border-b-2 border-emerald-700 text-emerald-800" : "text-slate-500"}`}>Transaksi Selesai <span className="ml-1 rounded bg-emerald-50 px-2 py-0.5 text-xs">{count}</span></Link>
      <Link href={href("details")} aria-current={details ? "page" : undefined} className={`shrink-0 whitespace-nowrap px-3 py-3 text-sm font-semibold ${details ? "border-b-2 border-emerald-700 text-emerald-800" : "text-slate-500"}`}>Rincian Transaksi</Link>
      <Link href={href("draft")} aria-current={draft ? "page" : undefined} className={`shrink-0 whitespace-nowrap px-3 py-3 text-sm font-semibold ${draft ? "border-b-2 border-emerald-700 text-emerald-800" : "text-slate-500"}`}>Draft</Link>
    </nav>
    {draft ? <PosOpenTransactions userId={user.id} date={date} outletId={outlet.id} canResume={hasAction(user, "pos", "create")} catalog={await loadPosCatalog(db)} /> : details ? <><p className="text-xs text-slate-500">{outlet.name} · {count} pesanan · {user.permissions.includes("monitoring-outlet") ? "Seluruh kasir di outlet ini" : "Transaksi Anda"}</p><PosProductSummary totals={productTotals} /></> : <>
      <PosHistorySummary key={date} totals={{ gross, cash: channelTotal("TUNAI"), qris: channelTotal("QRIS"), shopee: channelTotal("Shopee Food"), grab: channelTotal("Grab Food"), gofood: channelTotal("GoFood"), expenses: expenseTotal, opening: openingCash, outlets: outletCount }} />
      <p className="text-xs text-slate-500">{outlet.name} · {count} pesanan · {user.permissions.includes("monitoring-outlet") ? "Seluruh kasir di outlet ini" : "Transaksi Anda"} · Total dari seluruh halaman pada tanggal pilihan.</p>
      <section aria-label="Daftar transaksi selesai" className="panel overflow-hidden">
        <div className="overflow-x-auto"><table aria-label="Riwayat transaksi" className="pos-history-table w-full text-left text-sm">
          <thead><tr>{["Pesanan / Waktu", "Kasir", "Pembayaran", "Total", "Rincian"].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
          <tbody>{sales.map(sale => <tr key={sale.id}>
            <td><span className="pos-history-order-id">{sale.id}</span><span className="mt-1 block text-xs text-slate-500">{sale.createdAt.toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} WIB <span className="ml-1 text-emerald-700">· Selesai</span></span></td>
            <td className="pos-history-cashier-cell">{sale.cashierName}</td>
            <td>{sale.method}</td>
            <td className="whitespace-nowrap font-bold text-emerald-900">{rupiah(sale.total)}</td>
            <td><details className="pos-history-order-details"><summary>Rincian pesanan</summary><div className="pos-history-order-items"><ul>{sale.lines.map(line => <li key={line.id}><span>{line.quantity} × {line.productName}<small>{rupiah(line.unitPrice)} / item</small>{customizationLabels(readStoredCustomization(line.customization)).map(label => <small key={label}>{label}</small>)}</span><strong>{rupiah(line.total)}</strong></li>)}</ul><p>Crew: {sale.crewName}<br />Diterima: {rupiah(sale.received)}{sale.method === "TUNAI" && <><br />Kembalian: {rupiah(Math.max(0, sale.received - sale.total))}</>}</p></div></details></td>
          </tr>)}</tbody>
        </table></div>
        {!sales.length && <div className="grid justify-items-center gap-3 px-5 py-12 text-center text-slate-500"><UiIcon name="receipt" size={30} /><p>Belum ada transaksi selesai di {outlet.name} pada tanggal ini.</p><Link href="/pos" className="button-secondary mt-2">Buka POS Kasir</Link></div>}
      </section>
      {pages > 1 && <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500"><span>Halaman {page} dari {pages} · {count} pesanan</span><div className="flex gap-2">{page > 1 && <Link className="button-secondary" href={href("completed", page - 1)}>Sebelumnya</Link>}{page < pages && <Link className="button-secondary" href={href("completed", page + 1)}>Berikutnya</Link>}</div></div>}
    </>}
  </div>;
}
