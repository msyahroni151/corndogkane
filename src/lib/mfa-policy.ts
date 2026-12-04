type MfaAccount = {
  id: string;
  employeeId: string | null;
  role: { systemKey: string | null; mfaRequired: boolean } | null;
  employee?: { active: boolean; position: string } | null;
  mfaCredential?: unknown;
};

export function isCrewMfaExempt(account: MfaAccount) {
  return !!account.employeeId && !!account.employee?.active && !!account.role &&
    account.role.systemKey !== "OWNER" &&
    ["CREW OUTLET", "LEADER OUTLET", "LEADER AREA", "LEADER CREW", "CREW BACKUP", "CREW GUDANG", "LEADER GUDANG"].includes(account.employee.position.trim().toUpperCase());
}

export function requiresMfa(account: MfaAccount) {
  // Accounts outside the requested crew/leader scope keep the production MFA policy.
  return !isCrewMfaExempt(account);
}

// Existing authenticator enrollment must not override the crew/leader exception.
export function mfaChallengeRequired(account: MfaAccount) {
  return !isCrewMfaExempt(account) && (!!account.mfaCredential || requiresMfa(account));
}
