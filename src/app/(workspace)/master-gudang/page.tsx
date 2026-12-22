import InventoryWorkspace from "@/components/inventory-workspace";
import type { ComponentProps } from "react";
export default async function MasterGudangPage({ searchParams }: Pick<ComponentProps<typeof InventoryWorkspace>, "searchParams">) {
  return <InventoryWorkspace warehouseMaster searchParams={searchParams} />;
}
