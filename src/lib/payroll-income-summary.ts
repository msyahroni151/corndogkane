import type { PrismaClient } from "@/generated/prisma/client";
import { estimatePortalPay } from "@/lib/portal-pay-estimate";
import { applyOpeningActuals } from "@/lib/opening-payroll";
import { withCurrentOutletRates } from "@/lib/payroll-outlet-rates";
import { parseCivilDate } from "@/lib/placements";
import { isCurrentLedgerEntry } from "@/lib/bonus-period";

type BonusEntry = { kind: string; amount: number; date: Date; payrollId: string | null };
/** Bonus balances are fungible: withdrawals settle earlier earnings first. */
export function unpaidPeriodBonus(entries: BonusEntry[], from: Date, to: Date, asOf: Date, paidIds: ReadonlySet<string>) {
  let earlier = 0, earned = 0, withdrawn = 0;
  for (const entry of entries) {
    if (!isCurrentLedgerEntry(entry)) continue;
    if (entry.kind === "BONUS_WITHDRAWAL" && (entry.date <= asOf || !!entry.payrollId && paidIds.has(entry.payrollId))) withdrawn += entry.amount;
    if (entry.kind === "BONUS_EARNED" && entry.date <= to) {
      if (entry.date < from) earlier += entry.amount;
      else earned += entry.amount;
    }
  }
  return Math.max(0, earned - Math.max(0, withdrawn - earlier));
}

type Estimate = ReturnType<typeof estimatePortalPay>;
export function totalUnpaidIncome(values: Pick<Estimate, "base" | "allowance" | "standby" | "bonus" | "solo" | "overtime" | "days">[]) {
  return values.reduce((sum, value) => ({
    count: sum.count + (value.days > 0 || value.bonus > 0 || value.standby > 0 ? 1 : 0),
    days: sum.days + value.days,
    base: sum.base + value.base, backup: sum.backup + value.allowance,
    standby: sum.standby + value.standby, bonus: sum.bonus + value.bonus,
    solo: sum.solo + value.solo, overtime: sum.overtime + value.overtime,
    gross: sum.gross + value.base + value.allowance + value.standby + value.bonus + value.solo + value.overtime,
  }), { count: 0, days: 0, base: 0, backup: 0, standby: 0, bonus: 0, solo: 0, overtime: 0, gross: 0 });
}

/** Current attendance-based estimate; paid periods are excluded by the shared portal calculator. No writes. */
export async function loadUnpaidIncome(db: PrismaClient, from: string, to: string, today = to) {
  const start = parseCivilDate(from), end = parseCivilDate(to);
  const [employees, schedules, paid, ledger, operations, rates] = await Promise.all([
    db.employee.findMany({ where: { active: true }, select: { id: true, fullName: true, employeeCode: true, position: true, baseSalary: true, salaryBasis: true, employeeType: true, isTrainee: true } }),
    db.schedule.findMany({ where: { date: { gte: start, lte: end } }, include: { attendance: true }, orderBy: [{date:"asc"},{id:"asc"}] }),
    db.payroll.findMany({ where: { status: "PAID" }, select: { id: true, employeeId: true, startDate: true, endDate: true, lateDeduction: true } }),
    db.moneyEntry.findMany({ where: { status: "APPROVED" }, select: { id: true, employeeId: true, kind: true, amount: true, date: true, sourceId: true, payrollId: true } }),
    db.outletOperation.findMany({ where: { date: { gte: start, lte: end } }, select: { id: true, date: true, updatedAt: true, isOpening: true, outletId: true, outletName: true, crewId: true, openingCrewId: true, bonusDailyRate: true, outlet: {select:{dailyRate:true}}, salesPending: true, totalGross: true } }),
    db.outlet.findMany({ select: { id: true, dailyRate: true } }),
  ]);
  const currentRates = new Map(rates.map(row=>[row.id,row.dailyRate]));
  const values: Estimate[] = [], errors: {name:string;message:string}[] = [];
  for (const employee of employees) {
    try {
      const days = withCurrentOutletRates(applyOpeningActuals(schedules.filter(day=>day.employeeId===employee.id),operations),currentRates);
      const employeeLedger = ledger.filter(row=>row.employeeId===employee.id);
      const sales = Object.fromEntries(days.filter(day=>day.outletName?.trim().toUpperCase()==="CIJERAH").flatMap(day=>{
        const recap=operations.find(row=>row.outletId===day.outletId && +row.date===+day.date && !row.salesPending);
        return recap ? [[day.date.toISOString().slice(0,10),recap.totalGross]] : [];
      }));
      const employeePaid = paid.filter(row=>row.employeeId===employee.id);
      const value = estimatePortalPay(employee,days,schedules,employeePaid,employeeLedger,[],sales,0,end);
      const bonus = unpaidPeriodBonus(employeeLedger,start,end,parseCivilDate(today),new Set(employeePaid.map(row=>row.id)));
      values.push({...value,bonus});
    } catch (error) {
      errors.push({name:employee.employeeCode || employee.fullName,message:error instanceof Error ? error.message : "Data estimasi belum lengkap."});
    }
  }
  return { from, to, totals: totalUnpaidIncome(values), errors };
}
