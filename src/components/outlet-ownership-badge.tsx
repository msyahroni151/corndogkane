import { outletOwnershipOptions } from "@/lib/outlet-ownership";
export function OutletOwnershipBadge({ value }: { value?: string | null }) {
  const option = outletOwnershipOptions.find(option => option.value === value);
  return <span className={`inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 font-semibold ${option?.classes || "border-slate-200 bg-slate-50 text-slate-500"}`} style={{ fontSize: 11 }}><span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: option?.color || "#94a3b8" }} />{option?.label || "Belum ditentukan"}</span>;
}
