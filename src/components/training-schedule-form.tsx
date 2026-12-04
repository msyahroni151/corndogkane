"use client";
import { useActionState, useEffect, useState } from "react";
import { saveTrainingSchedule } from "@/app/training-schedule-actions";
import { useCloseFormDialog } from "@/components/form-dialog";
import { trainingModes } from "@/lib/training";
import { rupiah } from "@/lib/money";
export type TrainingEdit = { id: string; employeeId: string; version: string; mode: string; leaderId: string; notes: string; status: string; hasAttendance: boolean };
export function TrainingScheduleForm({ date, areaId, outletId, participants, leaders, dailyRate, edit }: {
  date: string; areaId: string; outletId: string; dailyRate: number;
  participants: { id: string; name: string }[]; leaders: { id: string; name: string }[]; edit?: TrainingEdit;
}) {
  const [state, action, pending] = useActionState(saveTrainingSchedule, {});
  const [participant, setParticipant] = useState(edit?.employeeId || "");
  const [mode, setMode] = useState(edit?.mode || "WITH_LEADER");
  const close = useCloseFormDialog();
  useEffect(() => { if (state.success && !pending) close?.(); }, [state.success, pending, close]);
  return <form action={action} aria-busy={pending} className="space-y-4 p-5 sm:p-6">
    <input type="hidden" name="date" value={date} /><input type="hidden" name="areaId" value={areaId} /><input type="hidden" name="outletId" value={outletId} />
    {edit && <><input type="hidden" name="id" value={edit.id} /><input type="hidden" name="version" value={edit.version} /></>}
    <fieldset disabled={pending || edit?.hasAttendance} className="space-y-4">
      <label className="field">Peserta training<select name="employeeId" value={participant} onChange={e => setParticipant(e.target.value)} disabled={!!edit}>
        <option value="">+ Nama peserta baru</option>{participants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      {edit && <input type="hidden" name="employeeId" value={participant} />}
      {!participant && <label className="field">Nama peserta training *<input name="traineeName" required maxLength={100} placeholder="Nama peserta (diisi oleh HR)" /></label>}
      <label className="field">Jenis training<select name="trainingMode" value={mode} onChange={e => setMode(e.target.value)}>{Object.entries(trainingModes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      {mode === "WITH_LEADER" && <label className="field">Leader pendamping *<select name="trainingLeaderId" defaultValue={edit?.leaderId || ""} required><option value="">Pilih leader yang jaga di outlet ini...</option>{leaders.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      {mode === "WITH_LEADER" && !leaders.length && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Jadwalkan Leader Crew di outlet dan tanggal ini terlebih dahulu.</p>}
      <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm"><p className="font-semibold">Upah per hari hadir: {rupiah(mode === "WITH_LEADER" ? 30000 : dailyRate)}</p><p className="mt-1 text-xs leading-5 text-slate-600">{mode === "WITH_LEADER" ? "Bonus omset menjadi hak leader pendamping." : "Bonus omset masuk ke saldo peserta training."} Dihitung dari absensi di menu Payroll. Nama peserta tidak masuk daftar karyawan kontrak.</p></div>
      <label className="field">Status jadwal<select name="status" defaultValue={edit?.status || "KERJA"}><option value="KERJA">Kerja</option><option value="LIBUR">Libur</option></select></label>
      <label className="field">Catatan<textarea name="notes" defaultValue={edit?.notes || ""} rows={2} maxLength={2000} /></label>
    </fieldset>
    {edit?.hasAttendance && <p className="text-sm text-amber-800">Absensi sudah diisi. Koreksi kehadiran di menu Absensi.</p>}
    {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
    <div className="flex justify-end border-t border-slate-100 pt-4"><button className="button-primary" disabled={pending || edit?.hasAttendance || mode === "WITH_LEADER" && !leaders.length}>{pending ? "Menyimpan…" : "Simpan jadwal training"}</button></div>
  </form>;
}
