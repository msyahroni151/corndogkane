import { parseCivilDate } from "@/lib/placements";

export function gridRangeDates(start: string, end: string) {
  const first = parseCivilDate(start), last = parseCivilDate(end);
  const count = (last.getTime() - first.getTime()) / 86400000 + 1;
  if (count < 1 || count > 31) throw Error("Pilih rentang maksimal 31 hari; tanggal selesai tidak boleh sebelum tanggal mulai.");
  return Array.from({length: count}, (_, index) => new Date(first.getTime() + index * 86400000).toISOString().slice(0, 10));
}

/** Adapt a single grid cell to the same validated input used by the period form. */
export function gridScheduleForm(input: FormData, regular: boolean) {
  const status = String(input.get("status") || "");
  if (!["KERJA", "LIBUR", "STANBY"].includes(status))
    throw Error("Status jadwal tidak valid.");
  const date = String(input.get("date") || "");
  parseCivilDate(date);
  const areaId = String(input.get("areaId") || "").trim();
  if (!areaId) throw Error("Pilih area jadwal.");
  const outletId = status === "KERJA" ? String(input.get("outletId") || "").trim() : "";
  if (status === "KERJA" && !outletId) throw Error("Pilih outlet bertugas.");
  const mode = String(input.get("entryMode") || "single");
  if (!["single", "range"].includes(mode) || (mode === "range" && status !== "KERJA"))
    throw Error("Mode pengisian jadwal tidak valid.");
  const dates = mode === "range" ? gridRangeDates(String(input.get("rangeStart") || ""), String(input.get("rangeEnd") || "")) : [date];
  const holidays = mode === "range" ? input.getAll("holiday") : status === "LIBUR" ? [date] : [];
  if (holidays.some(day => typeof day !== "string" || !dates.includes(day)) || new Set(holidays).size !== holidays.length)
    throw Error("Tanggal libur harus unik dan berada di dalam rentang yang dipilih.");
  const form = new FormData();
  form.set("employeeId", String(input.get("employeeId") || ""));
  form.set("gridAreaId", areaId);
  const prefix = regular ? "regular" : "backup";
  form.set(prefix + "OutletId", outletId);
  // Holiday overrides a one-day standby assignment without needing a dummy outlet.
  form.set(prefix + "Status", status === "KERJA"
    ? (input.get("opening") === "on" ? "OPENINGAN" : "KERJA")
    : "STANBY");
  if (regular) {
    form.set("regularStartDate", dates[0]);
    form.set("regularEndDate", dates[dates.length - 1]);
  } else {
    const outlet = String(form.get("backupOutletId") || ""), workStatus = String(form.get("backupStatus"));
    form.delete("backupOutletId"); form.delete("backupStatus");
    for (const day of dates) { form.append("backupDate", day); form.append("backupOutletId", outlet); form.append("backupStatus", workStatus); }
  }
  for (const day of holidays) form.append("holiday", String(day));
  return form;
}
