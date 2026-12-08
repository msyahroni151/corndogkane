/** Empty additive fields must not invalidate payroll drafts created before training existed. */
export function normalizePayrollDay<T extends {
  portalCaptures?: unknown[];
  trainingMode?: string | null;
  trainingLeaderId?: string | null;
  attendance: { lateFineWaiver?: string | null } | null;
}>(day: T) {
  return {
    ...day,
    portalCaptures: day.portalCaptures?.length ? day.portalCaptures : undefined,
    trainingMode: day.trainingMode || undefined,
    trainingLeaderId: day.trainingLeaderId || undefined,
    attendance: day.attendance && !day.attendance.lateFineWaiver
      ? { ...day.attendance, lateFineWaiver: undefined }
      : day.attendance,
  };
}
