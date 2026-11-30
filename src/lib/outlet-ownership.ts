export const outletOwnershipOptions = [
  { value: "INTERNAL", label: "Internal", classes: "border-emerald-200 bg-emerald-50 text-emerald-800", color: "#16835c" },
  { value: "EXTERNAL", label: "Eksternal", classes: "border-blue-200 bg-blue-50 text-blue-800", color: "#326ac5" },
  { value: "INVESTOR", label: "Investor", classes: "border-violet-200 bg-violet-50 text-violet-800", color: "#8454bd" },
] as const;
export type OutletOwnership = typeof outletOwnershipOptions[number]["value"];
export function isOutletOwnership(value: string): value is OutletOwnership {
  return outletOwnershipOptions.some(option => option.value === value);
}
