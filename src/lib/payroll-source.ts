/** Empty additive fields must not invalidate payroll drafts created before training existed. */
export function normalizePayrollDay<T extends {
  trainingMode?: string | null;
  trainingLeaderId?: string | null;
  attendance: { lateFineWaiver?: string | null } | null;
}>(day: T) {
  return {
    ...day,
    trainingMode: day.trainingMode || undefined,
    trainingLeaderId: day.trainingLeaderId || undefined,
    attendance: day.attendance && !day.attendance.lateFineWaiver
      ? { ...day.attendance, lateFineWaiver: undefined }
      : day.attendance,
  };
}
