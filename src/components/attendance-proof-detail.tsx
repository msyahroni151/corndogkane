import { captureStatus } from "@/lib/lateness-review";
import { rupiah } from "@/lib/money";
import Image from "next/image";
import { FormDialog } from "@/components/form-dialog";
import { AttendanceGps } from "@/components/attendance-gps";
import { PortalReview } from "@/components/portal-forms";

export type AttendanceProof = {
  reviewPurpose: string; lateEvidenceName: string | null;
  id: string; kind: string; method: string; status: string; capturedAt: Date;
  latitude: number | null; longitude: number | null; locationAccuracy: number | null;
  submissionNotes: string | null; decisionNotes: string | null; reviewedAt: Date | null;
};
export function AttendanceProofDetail({ name, date, proofs, canReview, fine, waiver }: { name: string; date: string; proofs: AttendanceProof[]; canReview: boolean; fine?: number; waiver?: string | null }) {
  return <FormDialog title={`Detail absensi · ${name}`} subtitle={date} trigger="Detail" wide triggerClassName="button-secondary">
    <div className="space-y-5">
      {fine !== undefined && <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"><p>Denda telat saat ini: <strong>{rupiah(fine)}</strong></p>{waiver && <p className="mt-2 whitespace-pre-wrap break-words text-emerald-800">Pembebasan denda HR: {waiver}</p>}</div>}
      {!proofs.length && <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">Belum ada foto absensi yang dikirim untuk jadwal ini. Absensi yang diinput manual tidak memiliki foto bukti.</p>}
      {proofs.map(c => <article key={c.id} className="overflow-hidden rounded-2xl border border-slate-200">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
          <div><h3 className="font-bold">Absen {c.kind === "IN" ? "masuk" : "pulang"}</h3><p className="mt-1 text-xs text-slate-500">{c.capturedAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB</p></div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${c.status === "APPROVED" ? "bg-emerald-50 text-emerald-700" : c.status === "REJECTED" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>{captureStatus(c)}</span>
        </header>
        <div className="grid gap-5 p-5 md:grid-cols-2">
          <div><Image src={`/api/portal/photo/cart/${c.id}`} width={640} height={800} unoptimized alt={`Foto absen ${c.kind === "IN" ? "masuk" : "pulang"} ${name}`} className="max-h-96 w-full rounded-xl bg-slate-100 object-contain" /><a href={`/api/portal/photo/cart/${c.id}`} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-emerald-700 underline">Perbesar foto</a><a href={`/api/portal/photo/cart/${c.id}?original=1`} target="_blank" rel="noreferrer" className="ml-4 mt-2 inline-block text-xs font-semibold text-slate-600 underline">Foto asli</a></div>
          <div className="space-y-5"><AttendanceGps latitude={c.latitude} longitude={c.longitude} accuracy={c.locationAccuracy} />
            <div><h4 className="text-xs font-semibold text-slate-500">Catatan crew</h4><p className="mt-2 whitespace-pre-wrap break-words text-sm">{c.submissionNotes || "Tidak ada catatan."}</p></div>
            {c.lateEvidenceName && <a className="block rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800 underline break-all" href={`/api/portal/late-evidence/${c.id}`} target="_blank" rel="noreferrer">Bukti telat: {c.lateEvidenceName}</a>}
            {c.reviewPurpose === "LATENESS" && <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">Kehadiran dan jam kerja tetap dihitung. Persetujuan alasan telat membebaskan denda; penolakan tetap mengenakan denda.</p>}
            {c.status === "PENDING" && canReview ? <PortalReview id={c.id} type="ATTENDANCE" lateness={c.reviewPurpose === "LATENESS"} /> : <div><h4 className="text-xs font-semibold text-slate-500">Keputusan HR</h4><p className="mt-2 whitespace-pre-wrap break-words text-sm">{c.decisionNotes || (c.reviewPurpose === "RECORD" ? "Jam kerja tercatat." : c.status === "PENDING" ? "Menunggu pemeriksaan HR." : "Tidak ada catatan keputusan.")}</p>{c.reviewedAt && <p className="mt-2 text-xs text-slate-500">{c.reviewedAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB</p>}</div>}
          </div>
        </div>
      </article>)}
    </div>
  </FormDialog>;
}
