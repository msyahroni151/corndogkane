import type { PrismaClient } from "@/generated/prisma/client";
import { payrollLines, payrollWageRows, type PayrollDay } from "@/lib/payroll";
import { isBackupEmployee, parseCivilDate } from "@/lib/placements";
import { isWarehouse } from "@/lib/schedules";
import { attendanceSummary } from "@/lib/attendance";
import { outstandingLoans } from "@/lib/loan-balances";
import { isCurrentLedgerEntry } from "@/lib/bonus-period";
import { settlementLeft, SETTLEMENT_PENDING_START } from "@/lib/settlements";
import { applyOpeningActuals, loadOpeningActuals } from "@/lib/opening-payroll";
import { withCurrentOutletRates } from "@/lib/payroll-outlet-rates";

type Employee = { id: string; position: string; baseSalary: number | null; salaryBasis: string | null; employeeType: string | null; isTrainee: boolean };
type Paid = { id: string; startDate: Date; endDate: Date; lateDeduction: number };
type Ledger = { id: string; kind: string; amount: number; date: Date; sourceId: string | null; payrollId: string | null };
export function estimatePortalPay(employee: Employee, days: PayrollDay[], coworkers: PayrollDay[], paid: Paid[], ledger: Ledger[], fines: PayrollDay[], sales: Record<string, number>, settlement: number, asOf: Date) {
  const unpaid = days.filter(d => d.date <= asOf && !paid.some(p => p.startDate <= d.date && p.endDate >= d.date));
  const leader = isBackupEmployee(employee) || employee.position.trim().toUpperCase() === "LEADER AREA";
  const lines = payrollLines(unpaid.map(d => ({ ...d, role: isWarehouse(d.role) ? d.role : leader ? "BACKUP" : "REGULER" })), coworkers,
    employee.salaryBasis === "HARIAN" || employee.employeeType === "HARIAN" ? employee.baseSalary || 0 : 0, 30000, sales);
  const sum = (key: "base" | "backup" | "standby" | "solo") => lines.reduce((n, l) => n + l[key], 0);
  const paidIds = new Set(paid.map(p => p.id));
  const bonus = Math.max(0, ledger.filter(e => isCurrentLedgerEntry(e) && (e.date <= asOf || e.kind === "BONUS_WITHDRAWAL" && !!e.payrollId && paidIds.has(e.payrollId)))
    .reduce((n, e) => n + (e.kind === "BONUS_EARNED" ? e.amount : e.kind === "BONUS_WITHDRAWAL" ? -e.amount : 0), 0));
  const loan = employee.isTrainee ? 0 : outstandingLoans(ledger).reduce((n, l) => n + l.left, 0);
  const late = Math.max(0, fines.filter(d => d.date <= asOf).reduce((n, d) => n + attendanceSummary(d, d.attendance).lateFine, 0) - paid.reduce((n, p) => n + p.lateDeduction, 0));
  const base = sum("base"), allowance = sum("backup"), standby = sum("standby"), solo = sum("solo"), overtime = lines.reduce((sum, line) => sum + (line.overtime ?? 0), 0), gross = base + allowance + standby + solo + overtime + bonus;
  const warehouse = days.some(day => isWarehouse(day.role)) || ["CREW GUDANG", "LEADER GUDANG", "LEADER SHIFT", "LEADER WAREHOUSE"].includes(employee.position.trim().toUpperCase());
  const wageRows: [string, number][] = warehouse ? payrollWageRows(lines, base, true) : [["Upah dasar", base]];
  return { wageRows, base, allowance, standby, solo, overtime, bonus, loan, late, settlement, gross, net: gross - loan - late - settlement,
    days: unpaid.filter(d => attendanceSummary(d, d.attendance).paidUnits > 0).length, units: lines.reduce((n, l) => n + l.units, 0), leader };
}

export async function loadPortalPayEstimate(db: PrismaClient, employee: Employee, today: string) {
  const from = today.slice(0, 7) + "-01", asOf = parseCivilDate(today);
  const [plannedDays, coworkers, paid, ledger, plannedFines, settlements] = await Promise.all([
    db.schedule.findMany({ where: { employeeId: employee.id, date: { gte: parseCivilDate(from), lte: asOf } }, include: { attendance: true }, orderBy: { date: "asc" } }),
    db.schedule.findMany({ where: { role: { in: ["CREW_GUDANG", "LEADER_SHIFT"] }, date: { gte: parseCivilDate(from), lte: asOf } }, include: { attendance: true } }),
    db.payroll.findMany({ where: { employeeId: employee.id, status: "PAID" }, select: { id: true, startDate: true, endDate: true, lateDeduction: true } }),
    db.moneyEntry.findMany({ where: { employeeId: employee.id, status: "APPROVED" } }),
    db.schedule.findMany({ where: { employeeId: employee.id, date: { lte: asOf } }, include: { attendance: true } }),
    db.settlementReview.findMany({ where: { employeeId: employee.id, status: "APPROVED", date: { gte: SETTLEMENT_PENDING_START, lte: asOf } }, include: { deductions: true, manualPayments: true } }),
  ]);
  try {
  const openingActuals = await loadOpeningActuals(db, employee.id, asOf, [...new Set(plannedFines.flatMap(day => day.outletId ? [day.outletId] : []))]);
  const days = applyOpeningActuals(plannedDays, openingActuals);
  const fines = applyOpeningActuals(plannedFines, openingActuals);
  const outletIds = [...new Set(days.flatMap(d => d.outletId ? [d.outletId] : []))];
  const [rates, recaps] = await Promise.all([
    db.outlet.findMany({ where: { id: { in: outletIds } }, select: { id: true, dailyRate: true } }),
    db.outletOperation.findMany({ where: { outletId: { in: outletIds }, date: { gte: parseCivilDate(from), lte: asOf }, salesPending: false }, select: { outletId: true, date: true, totalGross: true } }),
  ]);
  const sales = Object.fromEntries(days.filter(d => d.outletName?.trim().toUpperCase() === "CIJERAH").flatMap(d => {
    const row = recaps.find(r => r.outletId === d.outletId && +r.date === +d.date);
    return row ? [[d.date.toISOString().slice(0, 10), row.totalGross]] : [];
  }));
    return { from, to: today, value: estimatePortalPay(employee, withCurrentOutletRates(days, new Map(rates.map(outlet => [outlet.id, outlet.dailyRate]))), coworkers, paid, ledger, fines, sales,
      settlements.reduce((n, r) => n + settlementLeft(r), 0), asOf), error: null };
  } catch (e) {
    return { from, to: today, value: null, error: e instanceof Error ? e.message : "Data estimasi belum lengkap." };
  }
}
