import { managementScope, canManageEmployee, canOfferLoginRole, canAssignEmployeeRole } from "@/lib/employee-management";
import { LoginAccountForm } from "@/components/role-settings-forms";
import { hasAction, canManageRole } from "@/lib/permission-actions";
import { notFound, redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { EmployeeForm } from "@/components/employee-form";
async function Content({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireAccess("karyawan");
  const { id } = await params;
  const row = await getPrisma().employee.findUnique({ where: { id } });
  if (row?.isTrainee) notFound();
  if (!row) {
    if (/^EMP-WEB-[0-9]+$/.test(id)) {
      const canonicalId = "EMP-" + String(Number(id.slice(8))).padStart(5, "0");
      const migrated = await getPrisma().employee.findUnique({
        where: { id: canonicalId },
        select: { id: true },
      });
      if (migrated) redirect("/karyawan/" + encodeURIComponent(migrated.id));
    }
    notFound();
  }
  const values: Record<string, string> = {};
  values.recordVersion = row.updatedAt.toISOString();
  for (const [key, value] of Object.entries(row)) {
    if (value instanceof Date) values[key] = value.toISOString().slice(0, 10);
    else if (typeof value === "string") values[key] = value;
    else if (key === "baseSalary" && typeof value === "number") values[key] = String(value);
  }
  const canCreateAccount = hasAction(actor, "role", "create");
  const canEditAccount = hasAction(actor, "role", "edit");
  const account = canCreateAccount || canEditAccount ? await getPrisma().user.findUnique({
    where: {employeeId:row.id},
    select: {id:true,name:true,email:true,employeeId:true,roleId:true,active:true,updatedAt:true,role:{select:{id:true,systemKey:true,permissions:true}}},
  }) : null;
  const canManageAccount = account ? canEditAccount && !!account.role && canAssignEmployeeRole(actor, account.role,row) : canCreateAccount && canManageEmployee(actor,row);
  const roles = canManageAccount ? (await getPrisma().accessRole.findMany({orderBy:{name:"asc"}})).filter(r=>canAssignEmployeeRole(actor,r,row)).map(r=>({id:r.id,name:r.name,active:r.active})) : [];
  return <div className="space-y-6">
    <EmployeeForm key={row.id} id={row.id} values={values} management={managementScope(actor)} />
    {canManageAccount && <section className="panel overflow-hidden" aria-label="Akun login karyawan">
      <div className="border-b border-slate-100 px-6 py-5"><h2 className="text-sm font-bold">Akun Login Karyawan</h2><p className="mt-1 text-xs text-slate-500">{account ? "Kelola email, role, dan password akun karyawan ini." : "Buat akun dengan email dan password untuk karyawan ini."}</p></div>
      <LoginAccountForm key={account ? account.id+account.updatedAt.toISOString() : row.id} fixedEmployee={{id:row.id,name:row.fullName,active:row.active}} employees={[]} roles={roles} values={account ? {id:account.id,name:account.name,email:account.email,employeeId:account.employeeId,roleId:account.roleId,active:account.active,version:account.updatedAt.toISOString()} : undefined} />
    </section>}
  </div>;
}
export default function EditEmployee(props: { params: Promise<{ id: string }> }) {
  return <Content {...props} />;
}
