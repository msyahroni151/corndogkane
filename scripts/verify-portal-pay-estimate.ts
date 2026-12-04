import assert from "node:assert/strict";
import { estimatePortalPay } from "../src/lib/portal-pay-estimate";
import type { PayrollDay } from "../src/lib/payroll";
const date = (s: string) => new Date(s + "T00:00:00Z");
const employee = { id: "A", position: "LEADER CREW", baseSalary: 0, salaryBasis: "HARIAN", employeeType: "HARIAN", isTrainee: false };
const day = (d: string, extra = {}): PayrollDay => ({ id: d, employeeId: "A", date: date(d), role: "REGULER", status: "KERJA", shift: null, outletId: "OUT-A", outletName: "ANTAPANI", outletDailyRate: 80000, location: null, startMinutes: 720, endMinutes: 1260, attendance: { status: "HADIR", checkInMinutes: 720, checkOutMinutes: null, checkInNextDay: false, checkOutNextDay: false }, ...extra });
const paidDay = day("2026-12-01", { attendance: { status: "HADIR", checkInMinutes: 723, checkOutMinutes: null, checkInNextDay: false, checkOutNextDay: false } });
const current = day("2026-12-02", { attendance: { status: "HADIR", checkInMinutes: 725, checkOutMinutes: null, checkInNextDay: false, checkOutNextDay: false } });
const days = [paidDay, current, day("2026-12-03", { status: "STANBY", attendance: null }), day("2026-12-06")];
const ledger = [
  ["E0", "BONUS_EARNED", 90000, "2026-10-31", null, null],
  ["E1", "BONUS_EARNED", 20000, "2026-11-30", null, null],
  ["E2", "BONUS_EARNED", 10000, "2026-12-02", null, null],
  ["W1", "BONUS_WITHDRAWAL", 5000, "2026-12-02", null, null],
  ["W2", "BONUS_WITHDRAWAL", 10000, "2026-12-31", null, "PAID"],
  ["L1", "LOAN", 30000, "2026-10-15", null, null],
  ["R1", "REPAYMENT", 15000, "2026-11-30", "L1", null],
  ["L2", "LOAN", 10000, "2026-12-15", null, null],
].map(([id, kind, amount, d, sourceId, payrollId]) => ({ id: String(id), kind: String(kind), amount: Number(amount), date: date(String(d)), sourceId: sourceId as string | null, payrollId: payrollId as string | null }));
const result = estimatePortalPay(employee, days, [], [{ id: "PAID", startDate: date("2026-12-01"), endDate: date("2026-12-01"), lateDeduction: 3000 }], ledger, [paidDay, current], {}, 12000, date("2026-12-05"));
assert.deepEqual([result.base, result.allowance, result.standby, result.bonus, result.loan, result.late, result.gross, result.net, result.days], [80000, 30000, 50000, 15000, 25000, 5000, 175000, 133000, 1]);
const regular = estimatePortalPay({ ...employee, position: "CREW OUTLET" }, [current], [], [], [], [current], {}, 0, date("2026-12-05"));
assert.equal(regular.allowance, 0); assert.equal(regular.net, 75000);
const warehouse = estimatePortalPay({ ...employee, position: "CREW GUDANG" }, [day("2026-12-02", { role: "CREW_GUDANG", shift: "FULL" })], [], [], [], [], {}, 0, date("2026-12-05"));
assert.equal(warehouse.base, 160000); assert.equal(warehouse.days, 1); assert.equal(warehouse.units, 2);
const cijerah = [day("2026-12-02", { outletName: "CIJERAH" }), day("2026-12-03", { outletName: "CIJERAH" })];
assert.throws(() => estimatePortalPay({ ...employee, position: "CREW OUTLET" }, cijerah, [], [], [], [], {}, 0, date("2026-12-05")), /CIJERAH/);
assert.equal(estimatePortalPay({ ...employee, position: "CREW OUTLET" }, cijerah, [], [], [], [], { "2026-12-02": 799999, "2026-12-03": 800000 }, 0, date("2026-12-05")).base, 195000);
console.log("PASS: paid/future days excluded; leader allowance and standby; unpaid bonus less withdrawals including paid payroll; loan balance carryover; late fines less paid deductions; warehouse full-shift units; CIJERAH thresholds and missing recap guard.");
