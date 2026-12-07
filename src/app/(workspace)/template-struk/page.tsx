import { requireAccess } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { loadReceiptTemplates } from "@/lib/receipt-template-data";
import { ReceiptTemplateEditor } from "@/components/receipt-template-editor";
export default async function Page() {
  await requireAccess("template-struk");
  const [records, outlets] = await Promise.all([
    loadReceiptTemplates(),
    getPrisma().outlet.findMany({
      where: { active: true, closed: false, area: { active: true } },
      select: { id: true, name: true, address: true, qris: { select: { updatedAt: true } } },
      orderBy: { name: "asc" },
    }),
  ]);
  return (
    <ReceiptTemplateEditor
      records={records}
      outlets={outlets.map(o => ({ id: o.id, name: o.name, address: o.address, qrisImageUrl: o.qris ? `/api/outlets/${encodeURIComponent(o.id)}/qris?v=${encodeURIComponent(o.qris.updatedAt.toISOString())}` : undefined }))}
      sampleDate={new Date().toISOString()}
    />
  );
}
