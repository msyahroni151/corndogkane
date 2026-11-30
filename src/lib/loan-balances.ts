type LoanEntry = { id: string; kind: string; amount: number; date: Date; sourceId: string | null };
export function outstandingLoans(entries: LoanEntry[]) {
  const paid = new Map<string, number>();
  for (const e of entries) if (e.kind === "REPAYMENT" && e.sourceId) paid.set(e.sourceId, (paid.get(e.sourceId) || 0) + e.amount);
  return entries.filter(e => e.kind === "LOAN").map(e => ({ id: e.id, date: e.date, left: e.amount - (paid.get(e.id) || 0) })).filter(e => e.left > 0);
}
export function loanPaymentDate(loan: Date, payment: Date) { return new Date(Math.max(+loan, +payment)); }
