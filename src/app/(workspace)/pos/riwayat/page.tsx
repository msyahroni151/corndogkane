import { PosPaymentFilter } from "@/components/pos-payment-filter";
import Link from "next/link";
import { PosHistoryPagination } from "@/components/pos-history-pagination";
import { randomUUID } from "node:crypto";
import { FormDialog } from "@/components/form-dialog";
import { SaleReturnForm, CopyOrderNumber } from "@/components/sale-return-forms";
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

export default async function OrderHistoryPage({ searchParams }: { searchParams: Promise<{ date?: string; status?: string; page?: string; size?: string; payment?: string }> }) {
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
  const size = [5,10,15,25,50,100].includes(Number(query.size)) ? Number(query.size) : 5;
  const paymentMethods: Record<string, string[]> = { cash: ["TUNAI"], qris: ["QRIS"], online: ["Shopee Food", "Grab Food", "GoFood"], shopee: ["Shopee Food"], grab: ["Grab Food"], gofood: ["GoFood"] };
  const payment = query.payment && Object.hasOwn(paymentMethods, query.payment) ? query.payment : "";
  const filteredWhere = { ...where, ...(payment ? { method: { in: paymentMethods[payment] } } : {}) };
  const filteredCount = payment && !draft && !details ? await db.saleTransaction.count({ where: filteredWhere }) : count;
  const pages = Math.max(1, Math.ceil(filteredCount / size));
  const page = Math.min(pages, Math.max(1, Number.isSafeInteger(Number(query.page)) ? Number(query.page) : 1));
  const productGroups = details ? await db.saleLine.groupBy({ by: ["productName", "customization"], where: { sale: where }, _sum: { quantity: true } }) : [];
  const productTotals = posProductTotals(productGroups.map(line => ({ productName: line.productName, quantity: line._sum.quantity || 0, customization: line.customization })));
  const sales = draft || details ? [] : await db.saleTransaction.findMany({ where: filteredWhere, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: size, skip: (page - 1) * size, select: {
    id: true, orderNumber: true, refundedTotal: true, returns: { select: { id: true, status: true } }, createdAt: true, cashierName: true, crewName: true, method: true, total: true, received: true,
    outlet: { select: { name: true } }, lines: { select: { id: true, productName: true, quantity: true, unitPrice: true, total: true, customization: true }, orderBy: { id: "asc" } },
  } });
  const href = (view: "completed" | "details" | "draft", n = 1) => {
    const params = new URLSearchParams();
    if (payment) params.set("payment", payment);
    if (size !== 5) params.set("size",String(size));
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4"><PosPaymentFilter value={payment} /><p className="text-xs text-slate-500">{filteredCount} pesanan{payment ? " sesuai filter pembayaran" : ""}</p></div>
        <div className="overflow-x-auto"><table aria-label="Riwayat transaksi" className="pos-history-table pos-orders-table w-full text-left text-sm">
          <thead><tr>{["ID Pesanan / Waktu", "Kasir", "Pembayaran", "Total", "Rincian", "Aksi"].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
          <tbody>{sales.map(sale => <tr key={sale.id}>
            <td><span className="pos-history-order-id">{sale.orderNumber || sale.id}</span><CopyOrderNumber value={sale.orderNumber || sale.id}/><span className="mt-1 block text-xs text-slate-500">{sale.createdAt.toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })} WIB <span className="ml-1 text-emerald-700">· {sale.total === 0 && sale.refundedTotal > 0 ? "Diretur seluruhnya" : sale.refundedTotal > 0 ? "Retur sebagian" : "Selesai"}</span></span></td>
            <td className="pos-history-cashier-cell">{sale.cashierName}</td>
            <td>{sale.method}</td>
            <td className="whitespace-nowrap font-bold text-emerald-900">{rupiah(sale.total)}{sale.refundedTotal > 0 && <small className="block font-normal text-amber-800">Retur: {rupiah(sale.refundedTotal)}</small>}</td>
            <td><details className="pos-history-order-details"><summary>Rincian pesanan</summary><div className="pos-history-order-items"><ul>{sale.lines.map(line => <li key={line.id}><span>{line.quantity} × {line.productName}<small>{rupiah(line.unitPrice)} / item</small>{customizationLabels(readStoredCustomization(line.customization)).map(label => <small key={label}>{label}</small>)}</span><strong>{rupiah(line.total)}</strong></li>)}</ul><p>Crew: {sale.crewName}<br />Diterima: {rupiah(sale.received)}{sale.method === "TUNAI" && <><br />Kembalian: {rupiah(Math.max(0, sale.received - sale.total))}</>}</p></div></details></td>
          <td>{sale.total > 0 && !sale.returns.some(r => r.status === "PENDING") && hasAction(user,"pos","create") && <FormDialog title="Ajukan retur pesanan" trigger="Retur" wide><SaleReturnForm saleId={sale.id} orderNumber={sale.orderNumber || sale.id} requestKey={randomUUID()} lines={sale.lines.filter(l => l.quantity > 0).map(l => ({id:l.id,name:[l.productName,...customizationLabels(readStoredCustomization(l.customization))].join(" · "),quantity:l.quantity,price:l.unitPrice}))}/></FormDialog>}{sale.returns.length > 0 && <Link className="mt-2 block text-xs text-emerald-700 underline" href={"/retur-pembeli?q="+encodeURIComponent(sale.orderNumber || sale.id)}>{sale.returns.some(r => r.status === "PENDING") ? "Menunggu admin" : "Lihat retur"}</Link>}</td></tr>)}</tbody>
        </table></div><PosHistoryPagination page={page} size={size} total={filteredCount}/>
        {!sales.length && <div className="grid justify-items-center gap-3 px-5 py-12 text-center text-slate-500"><UiIcon name="receipt" size={30} /><p>Belum ada transaksi{payment ? " sesuai filter pembayaran" : " selesai"} di {outlet.name} pada tanggal ini.</p><Link href="/pos" className="button-secondary mt-2">Buka POS Kasir</Link></div>}
      </section>
      </>}
  </div>;
}
