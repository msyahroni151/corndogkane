"use server";
import { canManageEmployee, canAssignEmployeeRole } from "@/lib/employee-management";
import { hashPassword } from "@/lib/security";
import { isValidNewPassword, passwordError } from "@/lib/password-policy";
import { canManageRole } from "@/lib/permission-actions";
import { rolePermissions } from "@/lib/permissions";
import { revokeAuthentication } from "@/lib/auth-revocation";
import { allocateBusinessId } from "@/lib/business-id";

import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { departments, usesOutletDailyRate, outletPositions } from "@/lib/employee-fields";
import type { FormState } from "@/lib/form-state";
function read(form: FormData) {
  const get = (key: string) => String(form.get(key) || "").trim();
  const optional = (key: string) => get(key) || null;
  const date = (key: string) => {
    const raw = get(key);
    if (!raw) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new Error("Tanggal tidak valid.");
    const value = new Date(raw + "T00:00:00.000Z");
    if (!Number.isFinite(value.getTime()) || value.toISOString().slice(0, 10) !== raw)
      throw new Error("Tanggal tidak valid.");
    return value;
  };
  const fullName = get("fullName"),
    department = get("department"),
    position = get("position");
  if (!fullName || !department || !position)
    throw new Error("Nama lengkap, departemen, dan jabatan wajib diisi.");
  if (department === "OPERASIONAL OUTLET" && !outletPositions.includes(position as never))
    throw new Error("Jabatan Operasional Outlet hanya Crew Outlet, Leader Crew, atau SPV.");
  for (const [key, value] of form.entries())
    if (typeof value === "string" && value.length > (key === "notes" ? 2000 : 254))
      throw new Error("Isian terlalu panjang.");
  const activityStatus = get("activityStatus");
  if (!["AKTIF", "RESIGN", "BLACKLIST"].includes(activityStatus)) throw new Error("Status aktif tidak valid.");
  const outletDailyRate = usesOutletDailyRate({
    position,
  });
  const salaryBasis =
      outletDailyRate || get("employeeType") === "HARIAN"
        ? "HARIAN"
        : get("employeeType") === "TETAP"
          ? "BULANAN"
          : optional("salaryBasis"),
    employmentStatus = optional("employmentStatus");
  if (salaryBasis && !["HARIAN", "BULANAN"].includes(salaryBasis))
    throw new Error("Basis gaji tidak valid.");
  if (employmentStatus && !["KONTRAK", "PEGAWAI TETAP"].includes(employmentStatus))
    throw new Error("Status kerja tidak valid.");
  const employeeType = optional("employeeType");
  if (employeeType && !["HARIAN", "TETAP"].includes(employeeType))
    throw new Error("Tipe karyawan tidak valid.");
  const salary = get("baseSalary");
  const baseSalary = outletDailyRate || salary === "" ? null : Number(salary);
  if (
    baseSalary !== null &&
    (!/^\d+$/.test(salary) ||
      !Number.isSafeInteger(baseSalary) ||
      baseSalary < 0 ||
      baseSalary > 1000000000)
  )
    throw new Error("Gaji pokok harus berupa nominal rupiah yang valid.");
  const joinedAt = date("joinedAt"),
    leftAt = date("leftAt");
  if (joinedAt && leftAt && leftAt < joinedAt)
    throw new Error("Tanggal keluar tidak boleh sebelum tanggal masuk.");
  return {
    fullName,
    ...(form.has("employeeType") ? { employeeType } : {}),
    ...(!outletDailyRate && form.has("baseSalary") ? { baseSalary } : {}),
    department,
    position,
    activityStatus,
    active: activityStatus === "AKTIF",
    salaryBasis,
    employmentStatus,
    joinedAt,
    leftAt,
    nik: optional("nik"),
    employeeCode: optional("employeeCode"),
    ...(form.has("workPattern") ? { workPattern: optional("workPattern") } : {}),
    phone: optional("phone"),
    bankName: optional("bankName"),
    bankAccountNumber: optional("bankAccountNumber"),
    bankAccountName: optional("bankAccountName"),
    notes: optional("notes"),
  };
}
async function assertCanDeactivateEmployee(tx: Prisma.TransactionClient, existingId: string, actorRole: string | null | undefined) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(816031)`;
          const owner = await tx.user.findFirst({
            where: { employeeId: existingId, active: true, role: { systemKey: "OWNER" } },
            select: { id: true, roleId: true },
          });
          if (owner && actorRole !== "OWNER") {
            const error = new Error(
              "Hanya Owner yang dapat menonaktifkan karyawan yang memiliki akun Owner.",
            );
            error.name = "EmployeeAccessValidation";
            throw error;
          }
          if (
            owner &&
            !(await tx.user.count({
              where: {
                id: { not: owner.id },
                active: true,
                roleId: owner.roleId,
                OR: [{ employeeId: null }, { employee: { active: true } }],
              },
            }))
          ) {
            const error = new Error(
              "Minimal satu akun Owner harus tetap aktif. Atur akun pengganti sebelum mengubah status karyawan ini.",
            );
            error.name = "EmployeeAccessValidation";
            throw error;
          }
        }
export async function saveEmployee(_: FormState, form: FormData): Promise<FormState> {
  await requireAccess("karyawan", form.get("id") || form.get("existingId") ? "edit" : "create");
  const actor = await requireAccess("karyawan");
  let data: ReturnType<typeof read>;
  try {
    data = read(form);
  } catch (error) {
    return { error: (error as Error).message };
  }
  const existingId = String(form.get("existingId") || "");
  if (!canManageEmployee(actor,data)) return {error:"HR hanya dapat mengelola Leader Crew, Crew Outlet, Leader Gudang, dan Crew Gudang pada departemen yang sesuai. Di luar itu memerlukan General Manager/Superadmin."};
  if (!departments.some((department) => department === data.department)) {
    if (!existingId) return { error: "Pilih departemen dari daftar yang tersedia." };
    const existing = await getPrisma().employee.findUnique({
      where: { id: existingId },
      select: { department: true },
    });
    if (!existing || existing.department !== data.department)
      return { error: "Pilih departemen dari daftar yang tersedia." };
  }
  const createAccount = form.get("createAccount") === "yes";
  if (createAccount) await requireAccess("role", "create");
  const email = String(form.get("accountEmail") || "").trim().toLowerCase();
  const password = String(form.get("accountPassword") || "");
  const roleId = String(form.get("accountRoleId") || "");
  if (createAccount && (existingId || !data.active)) return { error: "Akun baru hanya dapat dibuat untuk karyawan baru yang aktif." };
  if (createAccount && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) return { error: "Isi email login yang valid." };
  if (createAccount && !isValidNewPassword(password)) return { error: passwordError };
  if (createAccount && password !== form.get("accountConfirmation")) return { error: "Konfirmasi password belum sama." };
  const passwordHash = createAccount ? await hashPassword(password) : null;
  try {
    if (existingId) {
      await getPrisma().$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(816031)`;
        await tx.$executeRaw`SELECT id FROM employees WHERE id=${existingId} FOR UPDATE`;
        const current = await tx.employee.findUnique({ where: { id: existingId }, select: { activityStatus: true, updatedAt: true, department:true, position:true, isTrainee:true } });
        if (current && !canManageEmployee(actor,current)) {const error=new Error("Karyawan ini hanya dapat dikelola General Manager/Superadmin.");error.name="EmployeeAccessValidation";throw error;}
        if (current?.activityStatus === "BLACKLIST" && data.active && String(form.get("recordVersion") || "") !== current.updatedAt.toISOString()) {
          const error = new Error("Data blacklist sudah berubah. Muat ulang biodata sebelum mengaktifkan kembali karyawan.");
          error.name = "EmployeeAccessValidation";
          throw error;
        }
        if (!data.active) await assertCanDeactivateEmployee(tx, existingId, actor.roleSystemKey);
        await tx.employee.update({ where: { id: existingId }, data });
        if (!data.active) await revokeAuthentication(tx, { employeeId: existingId });
      });
    } else {
      await getPrisma().$transaction(async (tx) => {
        const id = await allocateBusinessId(tx, "employee");
        if (createAccount) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(816031)`;
          const role = await tx.accessRole.findUnique({ where: { id: roleId } });
          if (!role?.active || !rolePermissions(role).length || !canAssignEmployeeRole(actor, role, data)) {
            const error = new Error("Pilih role aktif yang boleh Anda kelola."); error.name = "EmployeeAccessValidation"; throw error;
          }
        }
        await tx.employee.create({ data: { id, ...data } });
        if (createAccount) {
          const account = await tx.user.create({ data: { name: data.fullName, employeeId: id, email, passwordHash: passwordHash!, roleId, active: true } });
          await tx.securityEvent.create({ data: { userId: actor.id, action: "ACCOUNT_PASSWORD_SET", outcome: "SUCCESS", metadata: { accountId: account.id, roleId, active: true } } });
        }
      });
    }
  } catch (error) {
    if (error instanceof Error && error.name === "EmployeeAccessValidation")
      return { error: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      return { error: "Email login, ID, NIK, atau kode nama sudah digunakan. Periksa data yang ada." };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025")
      return { error: "Data karyawan tidak ditemukan." };
    return { error: "Data belum tersimpan. Periksa koneksi database lalu coba lagi." };
  }
  revalidatePath("/karyawan");
  revalidatePath("/dashboard");
  revalidatePath("/role");
  return { success: "Biodata berhasil disimpan." };
}
export async function blacklistEmployee(_: FormState, form: FormData): Promise<FormState> {
  await requireAccess("karyawan", "edit");
  const actor = await requireAccess("karyawan");
  const id = String(form.get("id") || "").trim(), version = String(form.get("version") || "");
  if (!id || id.length > 254 || form.get("confirm") !== "yes") return { error: "Konfirmasi karyawan yang akan diblacklist." };
  try {
    await getPrisma().$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(816031)`;
      await tx.$executeRaw`SELECT id FROM employees WHERE id=${id} FOR UPDATE`;
      const row = await tx.employee.findUnique({ where: { id } });
      const fail = (message: string): never => { const error = new Error(message); error.name = "EmployeeAccessValidation"; throw error; };
      if (!row) fail("Data karyawan tidak ditemukan.");
      if (row && !canManageEmployee(actor,row)) fail("Karyawan ini hanya dapat dikelola General Manager/Superadmin.");
      if (row!.updatedAt.toISOString() !== version) fail("Data karyawan telah berubah. Muat ulang daftar lalu coba lagi.");
      await assertCanDeactivateEmployee(tx, id, actor.roleSystemKey);
      await tx.employee.update({ where: { id }, data: { activityStatus: "BLACKLIST", active: false } });
      await revokeAuthentication(tx, { employeeId: id });
    });
  } catch (error) {
    return { error: error instanceof Error && error.name === "EmployeeAccessValidation" ? error.message : "Blacklist belum tersimpan. Coba kembali." };
  }
  for (const route of ["/karyawan", "/karyawan/" + encodeURIComponent(id), "/dashboard", "/jadwal", "/absensi", "/rekap-saldo", "/payroll"]) revalidatePath(route);
  return { success: "Karyawan diblacklist dan otomatis tidak aktif." };
}
