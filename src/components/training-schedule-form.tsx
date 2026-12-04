"use client";
import { useActionState, useEffect, useId, useState } from "react";
import { saveTrainingSchedule } from "@/app/training-schedule-actions";
import { useCloseFormDialog } from "@/components/form-dialog";
import { EditableCombobox } from "@/components/editable-combobox";
import { rupiah } from "@/lib/money";
import "./training-schedule-form.css";

export type TrainingEdit = { id: string; employeeId: string; version: string; mode: string; leaderId: string; notes: string; status: string; hasAttendance: boolean };
export function TrainingScheduleForm({ date, areaId, outletId, participants, leaders, dailyRate, edit }: {
  date: string; areaId: string; outletId: string; dailyRate: number;
  participants: { id: string; name: string }[]; leaders: { id: string; name: string }[]; edit?: TrainingEdit;
}) {
  const [state, action, pending] = useActionState(saveTrainingSchedule, {});
  const [participant, setParticipant] = useState(edit?.employeeId || "");
  const [name, setName] = useState(participants.find(p => p.id === edit?.employeeId)?.name || "");
  const [mode, setMode] = useState(edit?.mode || "WITH_LEADER");
  const [leader, setLeader] = useState(edit?.leaderId || "");
  const [leaderSearch, setLeaderSearch] = useState(leaders.find(p => p.id === edit?.leaderId)?.name || "");
  const fieldId = useId(), close = useCloseFormDialog();
  const locked = !!edit?.hasAttendance;
  const paired = mode === "WITH_LEADER";
  const cleanName = name.trim();
  const existing = participants.find(p => p.name.trim().toLocaleLowerCase("id-ID") === cleanName.toLocaleLowerCase("id-ID"));
  const participantOptions = [
    ...participants.map(p => ({ value: p.id, label: p.name })),
    ...(cleanName && !existing ? [{ value: "__new__", label: `+ Tambahkan ${cleanName}` }] : []),
  ];
  useEffect(() => { if (state.success && !pending) close?.(); }, [state.success, pending, close]);
  return <form action={action} aria-busy={pending} className="training-entry-form">
    <input type="hidden" name="date" value={date} />
    <input type="hidden" name="areaId" value={areaId} />
    <input type="hidden" name="outletId" value={outletId} />
    <input type="hidden" name="employeeId" value={participant || existing?.id || ""} />
    <input type="hidden" name="traineeName" value={participant ? "" : cleanName} />
    {edit && <><input type="hidden" name="id" value={edit.id} /><input type="hidden" name="version" value={edit.version} /></>}
    <fieldset disabled={pending || locked} className="training-entry-fields">
      <div className="field">
        <label htmlFor={fieldId + "-participant"}>Peserta training <span className="training-required">*</span></label>
        <EditableCombobox id={fieldId + "-participant"} aria-label="Peserta training" inline required maxLength={100}
          placeholder="Nama peserta" value={name} selectedValue={participant || existing?.id} options={participantOptions} readOnly={!!edit}
          onValueChange={text => { setName(text); setParticipant(""); }}
          onOptionSelect={id => {
            if (id === "__new__") { setParticipant(""); setName(cleanName); return; }
            const selected = participants.find(p => p.id === id);
            if (selected) { setParticipant(id); setName(selected.name); }
          }} />
        {!edit && <p className="training-helper">Pilih peserta yang sudah ada atau ketik nama baru.</p>}
      </div>
      <fieldset className="training-mode-group">
        <legend>Jenis training <span className="training-required">*</span></legend>
        <div className="training-mode-options">
          {[
            { id: "WITH_LEADER", title: "Dengan leader", description: "Didampingi leader pilihan", rate: 30000 },
            { id: "INDEPENDENT", title: "Mandiri", description: "Bertugas secara mandiri", rate: dailyRate },
          ].map(option => <label key={option.id} className={`training-mode-card ${mode === option.id ? "is-selected" : ""}`}>
            <input type="radio" name="trainingMode" value={option.id} checked={mode === option.id} onChange={() => setMode(option.id)} />
            <span className="training-mode-title">{option.title}</span>
            <span className="training-mode-description">{option.description}</span>
            <span className="training-mode-rate">{rupiah(option.rate)}<small> / hari hadir</small></span>
          </label>)}
        </div>
      </fieldset>
      <div className={paired ? "training-assignment-grid" : ""}>
        {paired && <div className="field">
          <label htmlFor={fieldId + "-leader"}>Leader pendamping <span className="training-required">*</span></label>
          <input type="hidden" name="trainingLeaderId" value={leader} />
          <EditableCombobox id={fieldId + "-leader"} aria-label="Leader pendamping" inline required
            placeholder="Pilih leader pendamping" value={leaderSearch} selectedValue={leader}
            pattern={leader ? undefined : "(?!)"} title="Pilih leader pendamping dari daftar."
            options={leaders.map(p => ({ value: p.id, label: p.name }))}
            onValueChange={text => { setLeaderSearch(text); setLeader(""); }}
            onOptionSelect={id => { setLeader(id); setLeaderSearch(leaders.find(p => p.id === id)?.name || ""); }} />
          <p className="training-helper">Bisa memilih leader dari area lain.</p>
        </div>}
        <fieldset className="training-status-group">
          <legend>Status jadwal</legend>
          <div className="training-status-options">
            {[{ id: "KERJA", label: "Kerja" }, { id: "LIBUR", label: "Libur" }].map(status => <label key={status.id}>
              <input type="radio" name="status" value={status.id} defaultChecked={(edit?.status || "KERJA") === status.id} />
              <span>{status.label}</span>
            </label>)}
          </div>
        </fieldset>
      </div>
      {paired && !leaders.length && <p role="status" className="training-warning">Belum ada leader aktif yang dapat dipilih. Periksa Data Karyawan.</p>}
      <aside className="training-pay-info" aria-label="Informasi upah training">
        <div><span>Upah per hari hadir</span><strong>{rupiah(paired ? 30000 : dailyRate)}</strong></div>
        <div><span>Bonus omset</span><strong>{paired ? "Untuk leader pendamping" : "Untuk peserta training"}</strong></div>
        <p>Upah dihitung berdasarkan absensi. {paired ? "Training dengan leader dibayar Rp30.000 per hari hadir." : "Training mandiri mengikuti tarif outlet."}</p>
      </aside>
      <details className="training-notes" open={!!edit?.notes || undefined}>
        <summary>Catatan <span>Opsional</span></summary>
        <label className="sr-only" htmlFor={fieldId + "-notes"}>Catatan training</label>
        <textarea id={fieldId + "-notes"} name="notes" defaultValue={edit?.notes || ""} rows={2} maxLength={2000} placeholder="Tambahkan catatan jika diperlukan" />
      </details>
    </fieldset>
    {locked && <p className="training-warning">Absensi sudah diisi. Koreksi kehadiran melalui menu Absensi.</p>}
    {state.error && <p role="alert" className="training-form-error">{state.error}</p>}
    <footer className="training-entry-footer">
      <p>Peserta dikelola dalam jadwal training.</p>
      <div><button type="button" className="button-secondary" disabled={pending} onClick={() => close?.()}>Batal</button>
        <button className="button-primary" disabled={pending || locked || paired && !leader}>{pending ? "Menyimpan…" : "Simpan jadwal training"}</button></div>
    </footer>
  </form>;
}