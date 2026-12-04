export const passwordMinLength = 6;
export const passwordMaxLength = 128;
export const passwordPattern = String.raw`.{6,128}`;
export const passwordHint = "Minimal 6 karakter. Huruf, angka, atau simbol boleh digunakan tanpa wajib kombinasi.";
export const passwordError =
  "Password harus berjumlah 6–128 karakter.";
const newPassword = new RegExp(`^(?:${passwordPattern})$`, "u");
export function isValidNewPassword(value: string) {
  return value.length <= passwordMaxLength && newPassword.test(value);
}
