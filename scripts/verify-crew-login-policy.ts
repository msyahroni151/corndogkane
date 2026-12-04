import assert from "node:assert/strict";
import { isCrewMfaExempt, mfaChallengeRequired } from "../src/lib/mfa-policy";
import { isValidNewPassword, passwordMinLength } from "../src/lib/password-policy";

assert.equal(passwordMinLength, 6);
for (const password of ["Ab1!xy", "abcdef", "123456", "!!!!!!", "abc123", "abc!!x"]) assert.ok(isValidNewPassword(password));
for (const password of ["", "Ab1!x", "abcde", "12345", "!!!!!", "x".repeat(129)]) assert.equal(isValidNewPassword(password), false);
assert.ok(isValidNewPassword("A1!" + "x".repeat(125)));

const account = { id: "test", employeeId: "emp-test", employee: { active: true, position: "CREW OUTLET" }, role: { systemKey: null, mfaRequired: true } };
for (const position of ["CREW OUTLET", "LEADER OUTLET", "LEADER AREA", "LEADER CREW", "CREW BACKUP", "CREW GUDANG", "LEADER GUDANG"]) {
  const crew = { ...account, employee: { active: true, position } };
  assert.ok(isCrewMfaExempt(crew));
  assert.equal(mfaChallengeRequired(crew), false);
  assert.equal(mfaChallengeRequired({ ...crew, mfaCredential: { userId: "test" } }), false);
  assert.equal(mfaChallengeRequired({ ...crew, role: { systemKey: "OWNER", mfaRequired: true } }), true);
}
for (const position of ["GENERAL MANAGER", "FINANCE & ACCOUNTING", "HR & GENERAL AFFAIRS", "ADMIN OPERASIONAL MALAM", "SUPERVISOR"]) {
  assert.equal(mfaChallengeRequired({ ...account, employee: { active: true, position } }), true);
}
assert.equal(isCrewMfaExempt({ ...account, employeeId: null }), false);
assert.equal(isCrewMfaExempt({ ...account, employee: { active: false, position: "CREW OUTLET" } }), false);
assert.equal(isCrewMfaExempt({ ...account, employee: null }), false);
console.log("PASS: 6–128 character password bounds without composition requirements; crew/leader login without MFA with or without prior enrollment; management and Owner still require MFA; employee identity required.");
