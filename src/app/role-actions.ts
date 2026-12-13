"use server";
import { isOwnerRole } from "@/lib/owner-role";
import { managementScope, canAssignEmployeeRole } from "@/lib/employee-management";
import { revokeAuthentication } from "@/lib/auth-revocation";
import {
  permissionActions,
  hasAction,
  canManageRole,
  roleActionPermissions,
} from "@/lib/permission-actions";
import { isValidNewPassword, passwordError } from "@/lib/password-policy";
import { requireAccess } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { hashPassword } from "@/lib/security";
import { permissionMenus, rolePermissions } from "@/lib/permissions";
import { revalidatePath } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import type { FormState } from "@/lib/form-state";
function invalid(message: string): never {
  const error = new Error(message);
  error.name = "RoleValidation";
  throw error;
}
function failure(error: unknown): FormState {
  if (error instanceof Error && error.name === "RoleValidation") return { error: error.message };
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
    return { error: "Nama role, email, atau akun karyawan sudah digunakan." };
  return { error: "Perubahan belum tersimpan. Periksa koneksi dan coba lagi." };
}
export async function saveAccessRole(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAccess("role", form.get("id") ? "edit" : "create");
  if (managementScope(actor) !== "ALL") return {error:"Pengaturan role hanya dapat dilakukan General Manager/Superadmin."};
  const get = (key: string) => String(form.get(key) || "").trim();
  try {
    const name = get("name").replace(/\s+/g, " ");
    if (isOwnerRole({name}) && actor.roleSystemKey !== "OWNER")
      invalid("Hanya Owner atau Superadmin yang dapat membuat role Superadmin.");
    if (!name || name.length > 100 || get("description").length > 1000)
      invalid("Isi nama role maksimal 100 karakter dan deskripsi maksimal 1000 karakter.");
    if (!["true", "false"].includes(get("active"))) invalid("Status role tidak valid.");
    const selected = form.getAll("permission").map(String);
    if (selected.some((key) => !permissionMenus.some((item) => item.key === key)))
      invalid("Hak akses menu tidak valid.");
    if (
      actor.roleSystemKey !== "OWNER" &&
      selected.some((key) => !actor.permissions.some((own) => own === key))
    )
      invalid("Anda tidak dapat memberikan hak akses melebihi hak akses akun Anda.");
    const permissions: Record<string, boolean | Record<string, string[]>> = Object.fromEntries(
      permissionMenus.map((item) => [item.key, selected.includes(item.key)]),
    );
    const rules: Record<string, string[]> = {};
    const requested = form.getAll("permissionAction").map(String);
    for (const value of requested) {
      const [menu, action, ...extra] = value.split(":");
      if (
        extra.length ||
        !permissionMenus.some((m) => m.key === menu) ||
        !permissionActions.some((a) => a === action)
      )
        invalid("Izin aksi tidak valid.");
    }
    for (const key of selected) {
      rules[key] = [
        "view",
        ...permissionActions.filter((a) => a !== "view" && requested.includes(key + ":" + a)),
      ];
      if (
        actor.roleSystemKey !== "OWNER" &&
        rules[key].some(
          (a) =>
            !hasAction(
              actor,
              key as (typeof actor.permissions)[number],
              a as (typeof permissionActions)[number],
            ),
        )
      )
        invalid("Izin aksi tidak boleh melebihi izin akun Anda.");
    }
    permissions._actions = rules;
    const active = get("active") === "true";
    if (isOwnerRole({name}) && !active) invalid("Role Superadmin harus tetap aktif.");
    if (active && !selected.length && !get("id") && !isOwnerRole({name}))
      invalid("Pilih minimal satu hak akses untuk role aktif.");
    await getPrisma().$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(816031)`;
      const old = get("id") ? await tx.accessRole.findUnique({ where: { id: get("id") } }) : null;
      if (get("id") && (!old || old.updatedAt.toISOString() !== get("version")))
        invalid("Role sudah berubah. Tutup popup dan muat ulang sebelum mengedit.");
      if (old && actor.roleSystemKey !== "OWNER" && !canManageRole(actor, old))
        invalid(
          "Role ini hanya dapat dikelola oleh Owner atau pengelola dengan hak akses yang sesuai.",
        );
      if (isOwnerRole(old) && (!active || name !== old!.name))
        invalid("Role Owner dan Superadmin harus tetap aktif dan namanya tidak boleh diubah.");
      if (active && !selected.length && !isOwnerRole({name,systemKey:old?.systemKey}))
        invalid("Pilih minimal satu hak akses untuk role aktif.");
      const duplicate = await tx.accessRole.findFirst({
        where: {
          name: { equals: name, mode: "insensitive" },
          ...(old ? { id: { not: old.id } } : {}),
        },
      });
      if (duplicate) invalid("Nama role sudah digunakan.");
      const data = {
        name,
        description: get("description") || null,
        active,
        ...(isOwnerRole(old) ? {} : { permissions }),
      };
      if (old) {
        await tx.accessRole.update({ where: { id: old.id }, data });
        if (
          !active ||
          JSON.stringify(roleActionPermissions(old)) !==
            JSON.stringify(roleActionPermissions({ permissions, systemKey: old.systemKey, name }))
        ) {
          await revokeAuthentication(tx, { roleId: old.id });
        }
      } else await tx.accessRole.create({ data: { ...data, permissions } });
      await tx.securityEvent.create({
        data: {
          userId: actor.id,
          action: "ROLE_SAVED",
          outcome: "SUCCESS",
          metadata: { roleId: old?.id || "new" },
        },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.name === "RoleValidation") {
      // Write after rollback; never store submitted email/password/form data.
      await getPrisma()
        .securityEvent.create({
          data: { userId: actor.id, action: "ACCESS_CHANGE_DENIED", outcome: "DENIED" },
        })
        .catch(() => undefined);
    }
    return failure(error);
  }
  revalidatePath("/role");
  return { success: "Pengaturan role berhasil disimpan." };
}
export async function saveLoginAccount(_: FormState, form: FormData): Promise<FormState> {
  const actor = await requireAccess("role", form.get("id") ? "edit" : "create");
  const get = (key: string) => String(form.get(key) || "").trim();
  try {
    const email = get("email").toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      invalid("Isi email login yang valid.");
    const password = String(form.get("password") || "");
    if ((!get("id") || password) && !isValidNewPassword(password)) invalid(passwordError);
    if (password && password !== form.get("confirmation"))
      invalid("Konfirmasi password belum sama.");
    if (!["true", "false"].includes(get("active"))) invalid("Status akun tidak valid.");
    const passwordHash = password ? await hashPassword(password) : undefined;
    await getPrisma().$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(816031)`;
        const old = get("id") ? await tx.user.findUnique({ where: { id: get("id") } }) : null;
        if (get("id") && (!old || old.updatedAt.toISOString() !== get("version")))
          invalid("Akun sudah berubah. Tutup popup dan muat ulang sebelum mengedit.");
        const role = await tx.accessRole.findUnique({ where: { id: get("roleId") } });
        const active = get("active") === "true";
        if (!role || (active && (!role.active || !rolePermissions(role).length)))
          invalid("Pilih role aktif yang memiliki hak akses menu.");
        const oldRole = old?.roleId
          ? await tx.accessRole.findUnique({ where: { id: old.roleId } })
          : null;
        const employeeId = old ? old.employeeId : get("employeeId");
        if (!old && !employeeId) invalid("Pilih karyawan yang akan diberikan akun login.");
        const employee = employeeId
          ? await tx.employee.findUnique({
              where: { id: employeeId },
              select: { id: true, fullName: true, active: true, department:true, position:true, isTrainee:true },
            })
          : null;
        if (employee?.isTrainee) invalid("Peserta training belum dapat dibuatkan akun karyawan kontrak.");
        if (employeeId && !employee) invalid("Karyawan tidak ditemukan.");
        if (managementScope(actor)!=="ALL" && (!employee || !canAssignEmployeeRole(actor,role,employee) || (oldRole && !canAssignEmployeeRole(actor,oldRole,employee)))) invalid("HR hanya dapat membuat akun crew outlet atau gudang sesuai departemen dan jabatannya. Akun lain memerlukan General Manager/Superadmin.");
        if (active && employee && !employee.active)
          invalid("Karyawan resign/tidak aktif tidak dapat diberi akun aktif.");
        if (old?.active && isOwnerRole(oldRole) && (!active || !isOwnerRole(role))) {
          const ownerRoles = (await tx.accessRole.findMany({where:{active:true},select:{id:true,name:true,systemKey:true}})).filter(isOwnerRole).map(row=>row.id);
          const otherOwners = await tx.user.count({
            where: {
              id: { not: old.id },
              roleId: { in: ownerRoles },
              active: true,
              OR: [{ employeeId: null }, { employee: { active: true } }],
            },
          });
          if (!otherOwners) invalid("Minimal satu akun Owner atau Superadmin harus tetap aktif.");
        }
        const data = {
          email,
          name: employee?.fullName || old!.name,
          roleId: role.id,
          active,
          ...(passwordHash ? { passwordHash } : {}),
        };
        if (old) {
          await tx.user.update({ where: { id: old.id }, data });
          if (
            passwordHash ||
            old.email !== email ||
            old.roleId !== role.id ||
            old.active !== active
          )
            await revokeAuthentication(tx, { id: old.id });
        } else
          await tx.user.create({
            data: { ...data, employeeId: employee!.id, passwordHash: passwordHash! },
          });
        await tx.securityEvent.create({
          data: {
            userId: actor.id,
            action: passwordHash ? "ACCOUNT_PASSWORD_SET" : "ACCOUNT_SAVED",
            outcome: "SUCCESS",
            metadata: { accountId: old?.id || "new", roleId: role.id, active },
          },
        });
      },
      { timeout: 10000 },
    );
  } catch (error) {
    if (error instanceof Error && error.name === "RoleValidation") {
      // Write after rollback; never store submitted email/password/form data.
      await getPrisma()
        .securityEvent.create({
          data: { userId: actor.id, action: "ACCESS_CHANGE_DENIED", outcome: "DENIED" },
        })
        .catch(() => undefined);
    }
    return failure(error);
  }
  revalidatePath("/role");
  return { success: "Pengaturan akun login berhasil disimpan." };
}
