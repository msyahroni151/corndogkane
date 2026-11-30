export type RevenueOutlet = { id: string; name: string; ownershipType: string | null; active: boolean; closed: boolean };
export type RevenueEntry = { outletId: string; date: string; gross: number; pending: boolean };
export type RevenueData = { months: [string, string]; outlets: RevenueOutlet[]; entries: RevenueEntry[]; today: string };
export type RevenueStat = { gross: number; days: number; average: number | null; pending: number };
export function monthWindow(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || Number(month.slice(0, 4)) < 2000 || Number(month.slice(0, 4)) > 2100) throw Error("Pilih bulan yang valid (2000–2100).");
  const year = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  const days = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return { from: month + "-01", to: month + "-" + days, days };
}
export function monthLabel(month: string) {
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(monthWindow(month).from + "T00:00:00Z"));
}
export function previousMonth(month: string) {
  const d = new Date(monthWindow(month).from + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7);
}
export function changePercent(current: number | null, previous: number | null) {
  if (current === null || previous === null) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return (current - previous) / previous * 100;
}
const stat = (rows: RevenueEntry[]): RevenueStat => {
  const final = rows.filter(r => !r.pending), gross = final.reduce((n, r) => n + r.gross, 0);
  return { gross, days: final.length, average: final.length ? gross / final.length : null, pending: rows.length - final.length };
};
export function compareOutletRevenue(data: RevenueData, options: { outletId: string; ownership: string; includeInactive: boolean; cutoff: number }) {
  const outlets = data.outlets.filter(o => (options.includeInactive || (o.active && !o.closed)) && (!options.outletId || o.id === options.outletId) && (!options.ownership || o.ownershipType === options.ownership));
  const ids = new Set(outlets.map(o => o.id));
  const accepted = data.entries.filter(e => ids.has(e.outletId) && e.date <= data.today && Number(e.date.slice(-2)) <= options.cutoff);
  const periods = data.months.map(month => accepted.filter(e => e.date.startsWith(month + "-")));
  const summaries = periods.map(stat);
  const rows = outlets.map(outlet => ({ outlet, a: stat(periods[0].filter(e => e.outletId === outlet.id)), b: stat(periods[1].filter(e => e.outletId === outlet.id)) }));
  const days = Array.from({ length: Math.max(...data.months.map(m => Math.min(monthWindow(m).days, options.cutoff))) }, (_, i) => {
    const day = i + 1; return { day, a: stat(periods[0].filter(e => Number(e.date.slice(-2)) === day)), b: stat(periods[1].filter(e => Number(e.date.slice(-2)) === day)) };
  });
  const indexed = periods.map(p => new Map(p.filter(e => !e.pending).map(e => [e.outletId + ":" + Number(e.date.slice(-2)), e])));
  const dailyRows = days.flatMap(({ day }) => outlets.flatMap(outlet => {
    const a = indexed[0].get(outlet.id + ":" + day), b = indexed[1].get(outlet.id + ":" + day);
    return a || b ? [{ outlet, day, a: a?.gross ?? null, b: b?.gross ?? null }] : [];
  }));
  return { outlets, summaries, rows, days, dailyRows };
}
