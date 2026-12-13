import { isOwnerRole } from "@/lib/owner-role";
type MfaAccount = {
  id: string;
  employeeId: string | null;
  role: { systemKey: string | null; name?: string; mfaRequired: boolean } | null;
  employee?: { active: boolean; position: string } | null;
  mfaCredential?: unknown;
};

export function isCrewMfaExempt(account: MfaAccount) {
  return !!account.employeeId && !!account.employee?.active && !!account.role &&
    !isOwnerRole(account.role) &&
    ["CREW OUTLET", "LEADER OUTLET", "LEADER AREA", "LEADER CREW", "CREW BACKUP", "CREW GUDANG", "LEADER GUDANG"].includes(account.employee.position.trim().toUpperCase());
}

export function requiresMfa(account: MfaAccount) {
  return !isCrewMfaExempt(account);
}

// Existing authenticator enrollment must not override the crew/leader exception.
export function mfaChallengeRequired(account: MfaAccount) {
  return !isCrewMfaExempt(account) && (!!account.mfaCredential || requiresMfa(account));
}
