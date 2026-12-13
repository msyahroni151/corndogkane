"use client";
import { useActionState, useEffect, useId, useState } from "react";
import { createGridSchedule } from "@/app/schedule-actions";
import { useCloseFormDialog } from "@/components/form-dialog";
import { EditableCombobox } from "@/components/editable-combobox";
import type { FormState } from "@/lib/form-state";
import { gridRangeDates } from "@/lib/grid-schedule";

export function ScheduleCellForm({ date, areaId, outletId = "", status, employees, rangeEmployees }: {
  date: string; areaId: string; outletId?: string; status: string;
  employees: { id: string; name: string }[];
  rangeEmployees?: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(createGridSchedule, {});
  const [employeeId, setEmployeeId] = useState("");
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState("single");
  const [start, setStart] = useState(date), [end, setEnd] = useState(date);
  const [holidays, setHolidays] = useState<string[]>([]);
  const crew = mode === "range" ? rangeEmployees || employees : employees;
  let days: string[] = [], rangeError = "";
  if (mode === "range") { try { days = gridRangeDates(start, end); } catch (e) { rangeError = (e as Error).message; } }
  const inputId = useId();
  const close = useCloseFormDialog();
  useEffect(() => { if (state.success && !pending) close?.(); }, [state.success, pending, close]);
  return <form action={action} aria-busy={pending} className="space-y-5 p-6">
    <input type="hidden" name="date" value={date} />
    <input type="hidden" name="areaId" value={areaId} />
    <input type="hidden" name="outletId" value={outletId} />
    <input type="hidden" name="status" value={status} />
    <input type="hidden" name="employeeId" value={employeeId} />
    <input type="hidden" name="entryMode" value={mode} />
    {status === "KERJA" && <fieldset disabled={pending} className="min-w-0"><legend className="mb-2 text-xs font-semibold text-slate-600">Cara pengisian</legend><div className="grid grid-cols-2 gap-2">{[["single", "Satu tanggal"], ["range", "Rentang tanggal"]].map(([key, label]) => <label key={key} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${mode === key ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200"}`}><input type="radio" name="entryChoice" value={key} checked={mode === key} onChange={() => {setMode(key); setEmployeeId(""); setSearch("");}}/>{label}</label>)}</div></fieldset>}
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <label htmlFor={inputId} className="mb-2 block text-xs font-semibold text-slate-600">Crew bertugas</label>
      <EditableCombobox id={inputId} aria-label="Pilih crew" placeholder="Cari kode nama crew..." required inline
        className="!rounded-lg !border !border-slate-200 !bg-white !px-3 !py-3 !text-sm"
        value={search} disabled={pending}
        options={crew.map((e) => ({ value: e.id, label: e.name }))}
        selectedValue={employeeId}
        onValueChange={(value) => { setSearch(value); setEmployeeId(""); }}
        onOptionSelect={(id) => { setEmployeeId(id); setSearch(crew.find((e) => e.id === id)?.name || ""); }} />
    </div>
    {mode === "range" && <fieldset disabled={pending} className="min-w-0 space-y-4">
      <div className="grid grid-cols-2 gap-3"><label className="field">Tanggal mulai<input type="date" name="rangeStart" required value={start} onChange={e => {setStart(e.target.value); setHolidays([]);}}/></label><label className="field">Tanggal selesai<input type="date" name="rangeEnd" required min={start} value={end} onChange={e => {setEnd(e.target.value); setHolidays([]);}}/></label></div>
      {rangeError ? <p role="alert" className="text-sm text-red-700">{rangeError}</p> : <div><p className="mb-2 text-xs font-semibold text-slate-600">Centang tanggal libur</p><div className="grid max-h-60 grid-cols-2 gap-2 overflow-y-auto">{days.map(day => <label key={day} className={`flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-xs ${holidays.includes(day) ? "border-rose-300 bg-rose-50 text-rose-800" : "border-slate-200"}`}><input type="checkbox" name="holiday" value={day} checked={holidays.includes(day)} onChange={e => setHolidays(old => e.target.checked ? [...old, day] : old.filter(d => d !== day))}/>{new Intl.DateTimeFormat("id-ID", {weekday:"short",day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(day+"T00:00:00Z"))}</label>)}</div><p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{days.length - holidays.length} hari masuk · {holidays.length} hari libur</p></div>}
    </fieldset>}
    {!crew.length && <p className="text-xs text-amber-700">Semua crew sudah memiliki jadwal pada tanggal ini. Gunakan Edit untuk mengubah jadwal yang ada.</p>}
    {status === "KERJA" && <label className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm"><input type="checkbox" name="opening" disabled={pending} /> Openingan</label>}
    <p className="text-xs leading-5 text-slate-500">Jam dan tarif kerja mengikuti Master Outlet. Crew yang sudah dijadwalkan pada tanggal ini tidak ditampilkan.</p>
    {state.error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
    {mode === "range" && <p className="text-xs leading-5 text-slate-500">Maksimal 31 hari per penyimpanan. Hari yang tidak dicentang menjadi jadwal masuk. Jika ada jadwal lama, penyimpanan dibatalkan seluruhnya agar tidak menimpa data.</p>}
    <div className="flex justify-end border-t border-slate-100 pt-4"><button disabled={pending || !employeeId || !!rangeError} className="button-primary">{pending ? "Menyimpan..." : mode === "range" ? "Simpan seluruh jadwal" : "Simpan jadwal"}</button></div>
  </form>;
}
