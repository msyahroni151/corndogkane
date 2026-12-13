import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { snapshotItems } from "@/lib/outlet-operations";
import { posProductTotals } from "@/lib/pos-product-totals";

type Line = { productName: string; quantity: number; customization: unknown };
type ExportOperation = { id: string; items: unknown; salesSource: string; manualSales?: unknown };
const ledgerSources = new Set(["POS", "POS_MANUAL_ADD", "MANUAL_ADD"]);

/** Use the chosen source's quantities, while preserving the existing final financial totals. */
export function exportOperationItems(operation: ExportOperation, lines: readonly Line[]) {
  const manual = operation.manualSales && typeof operation.manualSales === "object" && !Array.isArray(operation.manualSales)
    ? (operation.manualSales as { items?: unknown }).items : undefined;
  const items = snapshotItems(manual || operation.items);
  // REVIEW retains the recorded snapshot until the existing reconciliation is decided.
  if (!ledgerSources.has(operation.salesSource)) return items;
  const summary = posProductTotals(lines);
  for (const item of Object.values(items)) item.quantity = 0;
  const families: Record<string, string> = { moza: "mozarella", mix: "mix", sosis: "sosis", beng: "bengbeng" };
  for (const family of summary.families) if (families[family.key]) items[families[family.key]].quantity = family.quantity;
  for (const coating of summary.coatings) if (items[coating.key]) items[coating.key].quantity = coating.quantity;
  items.manis.quantity = summary.toppings.find(row => row.key === "sweet")?.quantity || 0;
  items.katushobushi.quantity = summary.toppings.find(row => row.key === "katsuobushi")?.quantity || 0;
  return items;
}

export async function loadExportOperationItems(db: Pick<PrismaClient, "$queryRaw">, operations: readonly ExportOperation[]) {
  const ids = operations.filter(row => ledgerSources.has(row.salesSource)).map(row => row.id);
  const groups = ids.length ? await db.$queryRaw<(Line & { operationId: string })[]>`
    SELECT s."operationId", l."productName", l.customization,
      SUM(l.quantity)::double precision AS quantity
    FROM sale_lines l JOIN sale_transactions s ON s.id = l."saleId"
    WHERE s."operationId" IN (${Prisma.join(ids)})
    GROUP BY s."operationId", l."productName", l.customization
  ` : [];
  const lines = new Map<string, Line[]>();
  for (const group of groups) {
    const rows = lines.get(group.operationId) || [];
    rows.push(group); lines.set(group.operationId, rows);
  }
  return new Map(operations.map(row => [row.id, exportOperationItems(row, lines.get(row.id) || [])]));
}
