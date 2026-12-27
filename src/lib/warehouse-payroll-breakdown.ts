import type { PayLine } from "@/lib/payroll";

export type WarehousePayKind = NonNullable<PayLine["warehouseDetail"]>["payKind"];
export type WarehouseDayContext = {
  date: string;
  shift: string | null;
  scheduledEnd: number | null;
  actualOut: number | null;
  actualOutNextDay: boolean;
};
export const warehousePayKindLabels: Record<WarehousePayKind, string> = {
  normal: "Upah normal",
  "double-full": "Upah double shift",
  "double-solo": "Upah per shift sendiri",
  partial: "Setengah hari",
  unpaid: "Libur / tidak dibayar",
};

/** Explain saved amounts; never recalculate an archived payroll from live attendance. */
export function warehousePayrollBreakdown(lines: PayLine[], start: string, end: string, context: WarehouseDayContext[] = []) {
  const rows = lines.filter(line => line.date >= start && line.date <= end).map(line => {
    const saved = line.warehouseDetail;
    const current = context.find(day => day.date === line.date);
    const kind: WarehousePayKind = saved?.payKind ?? (line.units <= 0 ? "unpaid" : line.units === 2 ? "double-full" : line.units < 1 ? "partial" : line.rate === 160000 ? "double-solo" : "normal");
    const times = saved ?? current;
    const minutes = line.overtimeMinutes ?? null;
    const paidMinutes = saved?.overtimePaidMinutes ?? (line.overtime !== undefined && line.overtime % 5000 === 0 ? line.overtime / 5000 * 30 : null);
    return {
      line, kind,
      shift: saved?.shift ?? (kind === "double-full" ? "FULL" : current?.shift ?? null),
      scheduledEnd: times?.scheduledEnd ?? null,
      actualOut: times?.actualOut ?? null,
      actualOutNextDay: times?.actualOutNextDay ?? false,
      minutes, paidMinutes,
      timeSource: saved ? "snapshot" as const : current ? "current" as const : "unavailable" as const,
    };
  });
  const categories: WarehousePayKind[] = ["normal", "double-full", "double-solo", "partial", "unpaid"];
  const groups = categories.map(kind => {
    const matching = rows.filter(row => row.kind === kind);
    return { kind, label: warehousePayKindLabels[kind], count: matching.length, dates: matching.map(row => row.line.date), total: matching.reduce((sum, row) => sum + row.line.base, 0) };
  }).filter(group => group.count > 0);
  return {
    rows, groups,
    workDays: rows.filter(row => row.line.units > 0).length,
    normalDays: rows.filter(row => row.kind === "normal").length,
    doubleDays: rows.filter(row => row.kind === "double-full" || row.kind === "double-solo").length,
    base: rows.reduce((sum, row) => sum + row.line.base, 0),
    overtime: rows.reduce((sum, row) => sum + (row.line.overtime ?? 0), 0),
    solo: rows.reduce((sum, row) => sum + row.line.solo, 0),
  };
}

/** Split saved base pay for earnings displays without changing its total. */
export function warehouseWageRows(lines: PayLine[], total: number): [string, number][] {
  if (!lines.length || lines.some(line => !line.date || typeof line.units !== "number" || typeof line.rate !== "number"))
    return [["Upah dasar gudang", total]];
  const result = warehousePayrollBreakdown(lines, "0000-01-01", "9999-12-31");
  const labels: Record<WarehousePayKind, string> = {
    normal: "Upah normal", "double-full": "Upah double shift", "double-solo": "Upah per shift sendiri",
    partial: "Upah setengah hari", unpaid: "Tidak dibayar",
  };
  const rows: [string, number][] = result.groups.filter(group => group.kind !== "unpaid").map(group => [`${labels[group.kind]} (${group.count} hari)`, group.total]);
  const difference = total - rows.reduce((sum, [, amount]) => sum + amount, 0);
  if (difference) rows.push(["Selisih rincian upah dalam arsip", difference]);
  return rows.length ? rows : [["Upah dasar gudang", total]];
}
