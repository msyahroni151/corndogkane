"use client";
import { LocalInput } from "@/components/local-input";
import { EditableCombobox } from "@/components/editable-combobox";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useCloseFormDialog } from "@/components/form-dialog";
import { saveLateFine } from "@/app/attendance-fine-actions";
import { createPayroll, decidePayroll, type PayrollFormState } from "@/app/payroll-actions";
import { rupiah } from "@/lib/money";
import type { FormState } from "@/lib/form-state";
import { SettlementPaymentForm, type SettlementPaymentSource } from "@/components/settlement-payment-form";
import "./payroll-form.css";

type LateDay = NonNullable<PayrollFormState["preview"]>["lateDays"][number];

function PayrollHrNote({ entry }: { entry: { date: string; outlet: string; notes: string } }) {
  const lines = entry.notes.split("\n").map(line => line.trim()).filter(Boolean);
  return (
    <article className="payroll-hr-note">
      <header className="payroll-hr-note-heading">
        <span>{entry.date}</span>
        <strong>{entry.outlet}</strong>
      </header>
      <dl className="payroll-hr-note-content">
        {lines.map((line, index) => {
          const cleaned = line
            .replace(/^(Koreksi absensi disetujui HR:\s*)Koreksi absensi HR:\s*/, "$1")
            .replace(/(Alasan telat disetujui HR)\s+\[c[a-z0-9]{20,}\]$/, "$1");
          const match = /^(Koreksi absensi disetujui HR|Pembebasan denda HR|Alasan telat disetujui|Alasan telat tidak disetujui|Menunggu keputusan alasan telat):\s*([\s\S]*)$/.exec(cleaned);
          return (
            <div key={index}>
              {match && <dt>{match[1]}</dt>}
              <dd>{match ? match[2] : cleaned}</dd>
            </div>
          );
        })}
      </dl>
    </article>
  );
}

function PayrollAttendanceCorrection({ day, onSaved }: { day: LateDay; onSaved: () => void }) {
  const [waive, setWaive] = useState(!!day.waiver);
  const [state, action, pending] = useActionState<FormState, FormData>(async (previous, form) => {
    const result = await saveLateFine(previous, form);
    if (result.success) onSaved();
    return result;
  }, {});
  return (
    <form
      action={action}
      aria-busy={pending}
      className="mt-4 space-y-4 rounded-xl border border-slate-200 p-4"
    >
      <input type="hidden" name="scheduleId" value={day.scheduleId} />
      <input type="hidden" name="scheduleVersion" value={day.scheduleVersion} />
      <input type="hidden" name="version" value={day.version} />
      <p className="font-medium">
        {day.date} · {day.outlet}
      </p>
      <dl className="grid gap-3 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2"><div><dt className="text-xs text-slate-500">Check-in tercatat</dt><dd className="mt-1 font-semibold">{day.checkIn}{day.checkInNextDay ? " (+1 hari)" : ""}</dd></div><div><dt className="text-xs text-slate-500">Check-out tercatat</dt><dd className="mt-1 font-semibold">{day.checkOut || "Belum absen pulang"}{day.checkOutNextDay ? " (+1 hari)" : ""}</dd></div></dl>
      <p className="text-xs leading-relaxed text-slate-500">Pembebasan denda tidak mengubah jam kehadiran. Untuk koreksi jam, gunakan <a href="/absensi" className="text-emerald-700 underline">Absensi pada Karyawan &amp; SDM</a>.</p>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={waive}
          onChange={(event) => setWaive(event.target.checked)}
        />
        Bebaskan denda
      </label>
      {waive ? (
        <label className="field">
          Alasan pembebasan denda
          <input
            name="lateFineWaiver"
            defaultValue={day.waiver}
            maxLength={500}
            pattern=".*\S.*"
            required
          />
        </label>
      ) : (
        <input type="hidden" name="lateFineWaiver" value="" />
      )}
      {state.error && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
      <button type="submit" className="button-primary" disabled={pending}>
        {pending ? "Menyimpan…" : "Simpan denda telat"}
      </button>
    </form>
  );
}

export function PayrollForm({
  employees = [],
  today,
  id,
}: {
  employees?: { id: string; name: string }[];
  today: string;
  id?: string;
}) {
  const [state, action, pending] = useActionState<PayrollFormState, FormData>(
    id ? decidePayroll : createPayroll,
    {},
  );
  const [employee, setEmployee] = useState("");
  const [employeeSearch, setEmployeeSearch] = useState("");
  const employeeInputId = useId();
  const [startDate, setStartDate] = useState(today.slice(0, 8) + "01");
  const [endDate, setEndDate] = useState(today);
  const [reviewed, setReviewed] = useState("");
  const [editLoans, setEditLoans] = useState(false);
  const [loanValues, setLoanValues] = useState<Record<string, string>>({});
  const [deductionsDirty, setDeductionsDirty] = useState(false);
  const [showLate, setShowLate] = useState(false);
  const [selectedDay, setSelectedDay] = useState("");
  const [settlementValues, setSettlementValues] = useState<Record<string,string>>({});
  const [showSettlements, setShowSettlements] = useState(false);
  const [paymentReview, setPaymentReview] = useState<SettlementPaymentSource | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const close = useCloseFormDialog();
  const handled = useRef(false);
  const inputKey = JSON.stringify([employee, startDate, endDate]);
  const preview = reviewed === inputKey ? state.preview : undefined;
  const day = preview?.lateDays.find((entry) => entry.scheduleId === selectedDay);
  useEffect(() => {
    if (state.success && !pending && !handled.current) {
      handled.current = true;
      close?.();
      router.push("/payroll?tersimpan=1");
    }
  }, [state.success, pending, close, router]);

  function resetPreview() {
    setReviewed("");
    setEditLoans(false);
    setLoanValues({});
    setDeductionsDirty(false);
    setShowLate(false);
    setSelectedDay("");
    setPaymentReview(null); setShowSettlements(false); setSettlementValues({});
  }

  return (
    <div className="panel payroll-calculation p-6">
      <form
        ref={formRef}
        action={action}
        onReset={(event) => event.preventDefault()}
        onSubmit={(event) => {
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          if (submitter === previewButton.current) {
            setReviewed(inputKey);
            setDeductionsDirty(false);
          }
        }}
        aria-busy={pending}
      >
        {id ? (
          <>
            <input type="hidden" name="id" value={id} />
            <p className="mb-4 font-semibold">{id}</p>
            <label className="field">
              Keputusan
              <select name="decision">
                <option value="PAID">Catat sudah dibayar</option>
                <option value="CANCELLED">Batalkan draft</option>
              </select>
            </label>
            <label className="field mt-4">Catatan HR (opsional)<textarea name="processNote" maxLength={5000} rows={4} placeholder="Catatan proses atau penjelasan penyesuaian payroll" /><span className="text-xs text-slate-500">Dapat dilihat karyawan pada rincian payroll di halaman kedua slip.</span></label>
            <p className="mt-4 text-sm text-slate-500">
              Catat setelah gaji dibayar. Potongan kasbon, pengambilan bonus, dan potongan selisih
              setoran akan masuk ke riwayat.
            </p>
          </>
        ) : (
          <>
            <fieldset disabled={pending} className="grid gap-5 sm:grid-cols-2">
              <div className="field sm:col-span-2">
                <label htmlFor={employeeInputId}>Karyawan *</label>
                <input type="hidden" name="employeeId" value={employee} />
                <EditableCombobox
                  id={employeeInputId}
                  inline
                  required
                  placeholder="Cari karyawan…"
                  title="Pilih karyawan dari daftar."
                  pattern={employee ? undefined : "(?!)"}
                  options={employees.map(({ id, name }) => ({ value: id, label: name }))}
                  value={employeeSearch}
                  selectedValue={employee}
                  onValueChange={(text) => {
                    setEmployeeSearch(text);
                    if (employee) {
                      setEmployee("");
                      resetPreview();
                    }
                  }}
                  onOptionSelect={(id) => {
                    const selected = employees.find((entry) => entry.id === id);
                    if (!selected) return;
                    setEmployee(selected.id);
                    setEmployeeSearch(selected.name);
                    if (selected.id !== employee) resetPreview();
                  }}
                />
              </div>
              <label className="field">
                Periode mulai *
                <LocalInput
                  type="date"
                  name="startDate"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    resetPreview();
                  }}
                  required
                />
              </label>
              <label className="field">
                Periode akhir *
                <LocalInput
                  type="date"
                  name="endDate"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    resetPreview();
                  }}
                  required
                />
              </label>
            </fieldset>
            {preview && (
              <div className="mt-6 space-y-4">
                <input type="hidden" name="previewVersion" value={preview.version} />
                <dl className="payroll-breakdown grid gap-2 rounded-xl bg-slate-50 p-4 text-sm">
                  <div className="flex justify-between gap-3 border-b border-slate-200 pb-2">
                    <dt>Total hari kerja</dt>
                    <dd className="font-semibold">
                      {(preview.workDays ?? preview.paidUnits).toLocaleString("id-ID")} hari
                    </dd>
                  </div>
                  {[
                    ...preview.wageRows,
                    ...(preview.backupEligible
                      ? [
                          ["Tunjangan jabatan", preview.backup],
                          ["Upah standby", preview.standby],
                        ]
                      : []),
                    ...(preview.warehouseBonus - preview.overtime > 0
                      ? [["Bonus jaga sendiri", preview.warehouseBonus - preview.overtime]]
                      : []),
                    ...(preview.overtime > 0 ? [["Upah lembur", preview.overtime]] : []),
                    ["Bonus omset", preview.bonus],
                    ["Total pendapatan kotor", preview.gross],
                    ...(preview.loanEligible ? [["Potongan kasbon", preview.loans.reduce((sum, loan) => sum + loan.amount, 0)]] : []),
                    ["Denda telat", preview.late],
                    ["Selisih setoran", preview.settlement],
                    ["Gaji bersih", preview.netPay],
                  ].map(([label, value]) => (
                    <div key={label} className={`flex justify-between gap-3 ${label === "Gaji bersih" ? "payroll-net" : label === "Total pendapatan kotor" ? "payroll-gross" : ""}`}>
                      <dt>{label}</dt>
                      <dd className="font-semibold">{rupiah(Number(value))}</dd>
                    </div>
                  ))}
                </dl>
                {!!preview.hrReferences?.length && (
                  <details className="payroll-hr-notes rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
                    <summary className="cursor-pointer font-semibold text-emerald-900">
                      Catatan HR · Absensi <span className="ml-2 text-xs font-normal">{preview.hrReferences.length} catatan</span>
                    </summary>
                    <div className="payroll-hr-note-list">
                      {preview.hrReferences.map((entry, index) => <PayrollHrNote key={index} entry={entry} />)}
                    </div>
                  </details>
                )}
                <div className="flex flex-wrap gap-2">
                  {preview.loanEligible && (
                    <button
                      type="button"
                      className="button-secondary"
                      onClick={() => setEditLoans(!editLoans)}
                    >
                      {editLoans ? "Tutup rincian kasbon" : "Edit kasbon"}
                    </button>
                  )}
                  {(preview.canEditAttendance || preview.lateDays.length > 0) && (
                    <button
                      type="button"
                      className="button-secondary"
                      onClick={() => {
                        setShowLate(!showLate);
                        setSelectedDay("");
                      }}
                    >
                      {showLate
                        ? "Tutup riwayat telat"
                        : preview.canEditAttendance
                          ? "Edit denda telat"
                          : "Lihat riwayat telat"}
                    </button>
                  )}
                  <button type="button" className="button-secondary" onClick={() => { setShowSettlements(!showSettlements); setPaymentReview(null); }}>{showSettlements ? "Tutup selisih setoran" : "Edit selisih setoran"}</button>
                </div>
                {editLoans && (
                  <p className="text-sm text-slate-500">
                    Seluruh sisa kasbon berjalan ditampilkan tanpa batas tanggal payroll. Isi 0 untuk menunda potongan. Klik Hitung ulang setelah mengubah nominal.
                  </p>
                )}
                {preview.loans.map((loan) =>
                  editLoans ? (
                    <label className="field" key={loan.id}>
                      {loan.id} · sisa {rupiah(loan.left)}
                      <input
                        type="number"
                        name={"loan:" + loan.id}
                        min="0"
                        max={loan.left}
                        step="1"
                        required
                        value={loanValues[loan.id] ?? String(loan.amount)}
                        onChange={(event) => {
                          setLoanValues({ ...loanValues, [loan.id]: event.target.value });
                          setDeductionsDirty(true);
                        }}
                      />
                    </label>
                  ) : (
                    <input
                      key={loan.id}
                      type="hidden"
                      name={"loan:" + loan.id}
                      value={loanValues[loan.id] ?? String(loan.amount)}
                    />
                  ),
                )}
                {showSettlements && <p className="text-xs leading-5 text-slate-500">Isi nominal yang akan dipotong pada payroll ini. Isi 0 untuk menunda; sisanya tetap tercatat. Klik Hitung ulang setelah mengubah nominal. Saldo berkurang setelah payroll dibayar.</p>}
                {showSettlements && !preview.settlementRows.length && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Tidak ada sisa selisih setoran untuk periode ini.</p>}
                {preview.settlementRows.map(r => showSettlements ? <div key={r.id} className="space-y-3 rounded-xl border border-slate-200 p-4">
                  <label className="field">{r.date} · {r.outlet} · sisa {rupiah(r.left)}
                    <input type="number" name={"settlement:"+r.id} aria-label={"Potongan selisih setoran "+r.id} min="0" max={r.left} step="1" required value={settlementValues[r.id] ?? String(r.deduction)} onChange={e => {setSettlementValues({...settlementValues,[r.id]:e.target.value});setDeductionsDirty(true);}} />
                  </label>
                  {preview.canEditSettlement && <button type="button" className="button-secondary" onClick={() => setPaymentReview(r)}>Catat pembayaran di luar payroll</button>}
                </div> : <input key={r.id} type="hidden" name={"settlement:"+r.id} value={settlementValues[r.id] ?? String(r.deduction)} />)}
                {editLoans && !preview.loans.length && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Tidak ada sisa kasbon.</p>}
                {showLate && !preview.lateDays.length && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Tidak ada riwayat denda telat.</p>}
                {showLate && (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50">
                        <tr>
                          {[
                            "Tanggal",
                            "Outlet / lokasi",
                            "Jam jadwal",
                            "Check-in / out",
                            "Telat",
                            "Denda",
                            "Aksi",
                          ].map((label) => (
                            <th key={label} className="p-2">
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {preview.lateDays.map((entry) => (
                          <tr key={entry.scheduleId} className="border-t border-slate-100">
                            <td className="p-2">{entry.date}</td>
                            <td className="p-2">{entry.outlet}</td>
                            <td className="p-2">
                              {entry.scheduledIn || "—"} / {entry.scheduledOut || "—"}
                            </td>
                            <td className="p-2">
                              {entry.checkIn || "—"}
                              {entry.checkInNextDay && " (+1)"} / {entry.checkOut || "—"}
                              {entry.checkOutNextDay && " (+1)"}
                            </td>
                            <td className="p-2">{entry.minutes} menit</td>
                            <td className="p-2">
                              {rupiah(entry.fine)}
                              {entry.waiver && (
                                <p className="text-xs text-slate-600">{entry.waiver}</p>
                              )}
                            </td>
                            <td className="p-2">
                              {entry.paid
                                ? "Periode dibayar"
                                : preview.canEditAttendance && (
                                    <button
                                      type="button"
                                      className="button-secondary"
                                      disabled={pending}
                                      onClick={() => setSelectedDay(entry.scheduleId)}
                                    >
                                      Edit denda
                                    </button>
                                  )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
        {state.error && (
          <p role="alert" className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {state.error}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          {id ? (
            <button disabled={pending} className="button-primary">
              {pending ? "Menyimpan…" : "Simpan keputusan"}
            </button>
          ) : (
            <>
              <button
                ref={previewButton}
                name="mode"
                value="preview"
                disabled={pending}
                className={preview ? "button-secondary" : "button-primary"}
              >
                {pending ? "Memproses…" : preview ? "Hitung ulang" : "Hitung payroll"}
              </button>
              {preview && (
                <button
                  name="mode"
                  value="save"
                  disabled={
                    pending ||
                    deductionsDirty ||
                    !!day || !!paymentReview ||
                    preview.netPay < 0 ||
                    preview.netPay > 1000000000
                  }
                  className="button-primary"
                >
                  Simpan draft
                </button>
              )}
            </>
          )}
        </div>
      </form>
      {paymentReview && <div className="mt-5"><SettlementPaymentForm key={paymentReview.id + paymentReview.left} review={paymentReview} onSaved={() => { setPaymentReview(null); setReviewed(""); formRef.current?.requestSubmit(previewButton.current ?? undefined); }} /></div>}
      {day && (
        <PayrollAttendanceCorrection
          key={day.version}
          day={day}
          onSaved={() => {
            setSelectedDay("");
            formRef.current?.requestSubmit(previewButton.current ?? undefined);
          }}
        />
      )}
    </div>
  );
}
