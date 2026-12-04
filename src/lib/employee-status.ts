import type { Prisma } from "@/generated/prisma/client";

export const employeeStatusLabels = { ALL: "Semua", AKTIF: "Aktif", RESIGN: "Resign", BLACKLIST: "Blacklist" };
export type EmployeeStatusFilter = keyof typeof employeeStatusLabels;

export function parseEmployeeStatus(value: unknown): EmployeeStatusFilter {
  return typeof value === "string" && Object.hasOwn(employeeStatusLabels, value)
    ? value as EmployeeStatusFilter : "ALL";
}
export function employeeStatus(employee: { active: boolean; activityStatus: string }) {
  return employee.activityStatus === "BLACKLIST" ? "BLACKLIST" : employee.active ? "AKTIF" : "RESIGN";
}
export function employeeStatusWhere(status: EmployeeStatusFilter): Prisma.EmployeeWhereInput {
  if (status === "BLACKLIST") return { activityStatus: "BLACKLIST" };
  if (status === "AKTIF") return { active: true, activityStatus: { not: "BLACKLIST" } };
  if (status === "RESIGN") return { active: false, activityStatus: { not: "BLACKLIST" } };
  return {};
}
export function employeeSearchWhere(q: string): Prisma.EmployeeWhereInput {
  return { isTrainee: false, ...(q ? {
    OR: ["id", "fullName", "employeeCode", "department"].map(key => ({ [key]: { contains: q, mode: "insensitive" as const } })),
  } : {}) };
}
