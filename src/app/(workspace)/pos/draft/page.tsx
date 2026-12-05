import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
export default async function DraftPage() {
  await requireAccess("pos");
  redirect("/pos/riwayat?status=draft");
}
