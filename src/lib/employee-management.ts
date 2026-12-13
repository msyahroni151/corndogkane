// Account provisioning scope is independent of payroll and employee job titles.
import { isOwnerRole } from "@/lib/owner-role";
export type ManagementActor = {roleSystemKey?: string|null; roleName?: string};
export type EmployeeTarget = {department:string;position:string;isTrainee?:boolean};
const normalized=(s:string)=>s.trim().toUpperCase().replace(/[^A-Z0-9]/g,"");
export function managementScope(actor:ManagementActor): "ALL"|"CREW"|"NONE" {
 if(isOwnerRole({systemKey:actor.roleSystemKey,name:actor.roleName})) return "ALL";
 return ["HUMANRESOURCE","HUMANRESOURCES","HRGENERALAFFAIRS"].includes(normalized(actor.roleName||"")) ? "CREW":"NONE";
}
export const crewJobs:Record<string,string[]>={"OPERASIONAL OUTLET":["LEADER CREW","CREW OUTLET"],"GUDANG & PRODUKSI":["LEADER GUDANG","CREW GUDANG"]};
export const managementJobs:Record<string,string[]>={...crewJobs,"SUPERVISOR":["AREA SUPERVISOR","ADMIN OPERASIONAL MALAM"],"PURCHASING":["PURCHASING"],"MAINTENANCE & ASSET":["MAINTENANCE & ASSET"],"FINANCE & ACCOUNTING":["FINANCE & ACCOUNTING"],"HR & GENERAL AFFAIRS":["HR & GENERAL AFFAIRS"],"MARKETING":["MARKETING"],"IT SYSTEM & DATA":["IT SYSTEM & DATA"]};
export function canManageEmployee(actor:ManagementActor,employee:EmployeeTarget) {
 if(employee.isTrainee) return false;
 const scope=managementScope(actor);
 return scope==="ALL" || scope==="CREW" && !!crewJobs[employee.department]?.includes(employee.position);
}
export function canOfferLoginRole(actor:ManagementActor,role:{id:string;systemKey?:string|null;name?:string|null}) {
 return managementScope(actor)==="ALL" || managementScope(actor)==="CREW" && !isOwnerRole(role) && !role.systemKey && ["ROLE-CREW-OUTLET","ROLE-GUDANG","ROLE-PORTAL-KARYAWAN"].includes(role.id);
}
export function canAssignEmployeeRole(actor:ManagementActor,role:{id:string;systemKey?:string|null;name?:string|null},employee:EmployeeTarget) {
 return canManageEmployee(actor,employee) && canOfferLoginRole(actor,role) && (managementScope(actor)==="ALL" || role.id==="ROLE-PORTAL-KARYAWAN" || role.id===(employee.department==="OPERASIONAL OUTLET"?"ROLE-CREW-OUTLET":"ROLE-GUDANG"));
}
export function jobLabel(value:string) {return value==="CREW BACKUP"?"LEADER CREW":value==="AREA SUPERVISOR"?"SUPERVISOR":value;}
