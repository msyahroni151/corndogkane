import { parseCivilDate } from "@/lib/placements";

export function incomeDateLabel(value: string) {
  try {
    return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" }).format(parseCivilDate(value));
  } catch {
    return "Pilih tanggal";
  }
}

export function payrollIncomePeriod(params: { incomeFrom?: string | string[]; incomeTo?: string | string[] }, today: string) {
  const defaults = { from: "2026-12-01", to: today };
  const from = (Array.isArray(params.incomeFrom) ? params.incomeFrom[0] : params.incomeFrom) || defaults.from;
  const to = (Array.isArray(params.incomeTo) ? params.incomeTo[0] : params.incomeTo) || defaults.to;
  try {
    parseCivilDate(from);
    parseCivilDate(to);
    if (from > to) throw new Error("Tanggal mulai tidak boleh melewati tanggal selesai.");
    if (to > today) throw new Error("Periode akumulasi hanya bisa dihitung sampai hari ini.");
    return { from, to, error: null };
  } catch (error) {
    return { ...defaults, error: error instanceof Error ? error.message : "Periode tidak valid." };
  }
}
