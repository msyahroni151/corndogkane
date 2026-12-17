export type PayrollRecordNotes = {
  kind: "payroll-notes-v1";
  notes: string;
  balances?: { category: string; id: string; date: string; before: number; deduction: number; remaining: number }[];
  decisions?: { at: string; by: string; decision: string; note: string }[];
};
export function readPayrollNotes(value: string): PayrollRecordNotes {
  try {
    const parsed = JSON.parse(value);
    if (parsed?.kind === "payroll-notes-v1" && typeof parsed.notes === "string") return parsed;
  } catch {}
  return { kind: "payroll-notes-v1", notes: value || "" };
}
