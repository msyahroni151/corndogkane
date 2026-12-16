"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type ScheduleOption = { id: string; label: string; canIn: boolean; canOut: boolean; outletName?: string | null };
type OutletOption = { id: string; name: string; areaName: string };
type Location = { latitude: number; longitude: number; accuracy: number };

function locate(): Promise<Location> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(Error("Browser ini belum mendukung lokasi GPS."));
    navigator.geolocation.getCurrentPosition(p => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }), () => reject(Error("Lokasi belum tersedia. Izinkan akses lokasi/GPS, lalu coba kembali.")), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}

export function PortalPhotoAttendance({ schedules, chooseOutlet = false, outlets = [] }: { schedules: ScheduleOption[]; chooseOutlet?: boolean; outlets?: OutletOption[] }) {
  const router = useRouter(), dialog = useRef<HTMLDialogElement>(null), video = useRef<HTMLVideoElement>(null), stream = useRef<MediaStream | null>(null), busyRef = useRef(false), cameraEpoch = useRef(0);
  const [scheduleId, setScheduleId] = useState(schedules.find(s => s.canIn || s.canOut)?.id || ""), [kind, setKind] = useState<"IN" | "OUT">("IN"), [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [photo, setPhoto] = useState(""), [location, setLocation] = useState<Location | null>(null), [error, setError] = useState(""), [success, setSuccess] = useState(""), [proofId, setProofId] = useState(""), [back, setBack] = useState(false);
  const requestKey = useRef("");
  const [notes, setNotes] = useState("");
  const [outletId, setOutletId] = useState("");
  const chosenOutlet = outlets.find(outlet => outlet.id === outletId);
  const [isOpen, setIsOpen] = useState(false);
  const [evidence, setEvidence] = useState<{ name: string; data: string } | null>(null);
  async function chooseEvidence(file?: File) {
    setEvidence(null); setError("");
    if (!file) return;
    if (file.size > 2097152 || !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type)) { setError("Gunakan JPG, PNG, WebP, atau PDF maksimal 2 MB."); return; }
    await run(async () => {
      const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(Error("Lampiran belum dapat dibaca.")); reader.readAsDataURL(file); });
      setEvidence({ name: file.name, data });
    });
  }
  const selectedId = schedules.some(s => s.id === scheduleId) ? scheduleId : schedules.find(s => s.canIn || s.canOut)?.id || "";
  const selected = schedules.find(s => s.id === selectedId);
  function stop() { cameraEpoch.current++; stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; setReady(false); }
  useEffect(() => () => { cameraEpoch.current++; stream.current?.getTracks().forEach(t => t.stop()); }, []);
  async function run(work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError("");
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : "Absensi belum dapat diproses. Coba kembali."); }
    finally { busyRef.current = false; setBusy(false); }
  }
  async function camera(rear: boolean) {
    stop(); const epoch = cameraEpoch.current;
    if (!navigator.mediaDevices?.getUserMedia) throw Error("Gunakan HTTPS atau localhost, lalu izinkan kamera di browser.");
    const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: rear ? "environment" : "user" }, width: { ideal: 960 }, height: { ideal: 1280 } } });
    if (epoch !== cameraEpoch.current || !dialog.current?.open || !video.current) { media.getTracks().forEach(t => t.stop()); return; }
    stream.current = media; video.current.srcObject = media;
    await video.current.play(); setReady(true);
  }
  function begin(value: "IN" | "OUT") {
    void run(async () => {
      if (value === "IN" && chooseOutlet && !chosenOutlet) throw Error("Pilih outlet bertugas sebelum mengambil foto absen.");
      setKind(value); setNotes(""); setEvidence(null); setPhoto(""); setLocation(null); setSuccess(""); setProofId(""); setBack(false); requestKey.current = crypto.randomUUID();
      dialog.current?.showModal(); setIsOpen(true); await camera(false);
    });
  }
  function close() { if (busyRef.current) return; stop(); dialog.current?.close(); setIsOpen(false); setError(""); setPhoto(""); }
  function take() {
    void run(async () => {
      const gps = await locate(), v = video.current;
      if (!v?.videoWidth || !stream.current) throw Error("Kamera belum siap. Coba buka kamera kembali.");
      const canvas = document.createElement("canvas"), scale = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight));
      canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale);
      canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
      let quality = 0.82, result = canvas.toDataURL("image/jpeg", quality);
      while (result.length > 260000 && quality > 0.3) { quality -= 0.1; result = canvas.toDataURL("image/jpeg", quality); }
      if (result.length > 260000) throw Error("Foto terlalu besar. Coba ambil ulang.");
      setLocation(gps); setPhoto(result); stop();
    });
  }
  function submit() {
    void run(async () => {
      const response = await fetch("/api/portal/attendance/photo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scheduleId: selectedId, kind, requestKey: requestKey.current, photo, location, notes, lateEvidence: evidence, ...(chooseOutlet && kind === "IN" ? { outletId } : {}) }) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Absensi belum tersimpan.");
      setSuccess(result.success); setProofId(result.captureId); stop(); dialog.current?.close(); setIsOpen(false); setPhoto(""); router.refresh();
    });
  }
  return <section className="panel space-y-5 p-5 sm:p-6">
    <div className="flex items-start gap-3"><span aria-hidden="true" className="rounded-2xl bg-emerald-50 p-3 text-emerald-800">◷</span><div><h2 className="text-lg font-bold">Absensi foto</h2><p className="mt-1 text-sm leading-relaxed text-slate-500">Ambil foto diri di tempat bertugas. Waktu WIB dan lokasi GPS ditambahkan pada bukti. Jam masuk dan pulang langsung tercatat. Jika terlambat, HR memeriksa alasan telat untuk menentukan pembebasan denda.</p></div></div>
    <label className="field">Jadwal bertugas<select value={selectedId} onChange={e => { setScheduleId(e.target.value); setOutletId(""); }} disabled={busy || isOpen}><option value="" disabled>Pilih jadwal...</option>{schedules.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
    {chooseOutlet && selected?.canIn && <div className="space-y-2 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
      <label className="field">Outlet bertugas <span className="text-red-600">*</span><select aria-label="Outlet bertugas" value={outletId} required disabled={busy || isOpen} onChange={e => setOutletId(e.target.value)}><option value="" disabled>Pilih outlet sebelum absen foto...</option>{outlets.map(outlet => <option key={outlet.id} value={outlet.id}>{outlet.name} · {outlet.areaName}</option>)}</select></label>
      <p className="text-xs leading-relaxed text-emerald-900">Pilih outlet tempat Anda bertugas hari ini. Jam kerja dan tarif mengikuti Master Outlet; POS mengikuti outlet yang tersimpan saat absen masuk.</p>
      {!outlets.length && <p role="alert" className="text-xs text-red-700">Belum ada outlet aktif yang buka. Hubungi HR.</p>}
    </div>}
    {chooseOutlet && selected?.canOut && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">Outlet absen pulang: <strong>{selected.outletName || "Sesuai absen masuk"}</strong></p>}
    {!schedules.length && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Belum ada jadwal yang dapat diabsen saat ini.</p>}
    <div className="grid gap-3 sm:grid-cols-2"><button className="button-primary" disabled={busy || !selected?.canIn || (chooseOutlet && !chosenOutlet)} onClick={() => begin("IN")}>Absen masuk</button><button className="button-secondary" disabled={busy || !selected?.canOut} onClick={() => begin("OUT")}>Absen pulang</button></div>
    <p className="text-xs leading-relaxed text-slate-500">Izinkan kamera dan lokasi saat diminta. Tidak memerlukan pendaftaran atau pencocokan wajah.</p>
    {success && <div role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{success}{proofId && <a className="mt-2 block font-semibold underline" href={`/api/portal/photo/cart/${proofId}`} target="_blank" rel="noreferrer">Lihat foto bukti</a>}</div>}
    {error && !isOpen && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <dialog ref={dialog} aria-labelledby="photo-attendance-title" onCancel={e => { e.preventDefault(); close(); }} className="fixed inset-0 m-auto max-h-[94dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl bg-white p-0 shadow-2xl backdrop:bg-slate-950/60">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-100 bg-white px-5 py-4"><div><p className="text-[10px] font-semibold uppercase tracking-widest text-emerald-700">Foto bukti kehadiran</p><h2 id="photo-attendance-title" className="mt-1 text-lg font-bold">Absen {kind === "IN" ? "masuk" : "pulang"}</h2></div><button className="button-secondary" disabled={busy} onClick={close}>Tutup</button></div>
      <div className="space-y-4 p-5"><p className="text-xs leading-relaxed text-slate-500">{chooseOutlet && kind === "IN" ? `${selected?.label.split(" - ")[0]} · ${chosenOutlet?.name || ""}` : selected?.label}</p>
        <div className="overflow-hidden rounded-2xl bg-slate-900">
          <video ref={video} autoPlay muted playsInline className={`${photo ? "hidden" : "block"} max-h-[45dvh] w-full object-contain ${back ? "" : "-scale-x-100"}`} />
          {photo && <Image src={photo} width={960} height={1280} alt="Pratinjau bukti kehadiran" unoptimized className="max-h-[45dvh] w-full object-contain" />}
        </div>
        {location && <p className="rounded-xl bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-900">Lokasi GPS: {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)} · Akurasi ±{Math.round(location.accuracy)} m</p>}
        <p className="text-xs leading-relaxed text-slate-500">Pastikan diri Anda dan tempat bertugas terlihat jelas. Jam absensi memakai waktu server saat foto dikirim.</p>
        {photo && <label className="field">Catatan (opsional)<textarea value={notes} onChange={e => setNotes(e.target.value)} disabled={busy} maxLength={1000} rows={3} placeholder="Contoh: alasan terlambat absen" /><span className="text-xs text-slate-500">Kosongkan jika tidak ada keterangan tambahan.</span></label>}
        {photo && kind === "IN" && <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2"><label className="field">Bukti telat (opsional)<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} onChange={e => void chooseEvidence(e.target.files?.[0])} /><span className="text-xs text-slate-500">JPG, PNG, WebP, atau PDF · Maksimal 2 MB. Absensi tetap dapat disimpan tanpa lampiran.</span></label>{evidence && <div className="flex items-center justify-between gap-3 text-xs"><span className="break-all">{evidence.name}</span><button type="button" disabled={busy} className="text-red-700 underline" onClick={() => setEvidence(null)}>Hapus lampiran</button></div>}</div>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {busy && <p role="status" className="text-sm text-emerald-800">{photo ? "Menyimpan absensi..." : "Menyiapkan kamera dan lokasi..."}</p>}
      </div>
      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-white px-5 py-4">
        {photo ? <><button className="button-secondary" disabled={busy} onClick={() => void run(async () => { setPhoto(""); setLocation(null); requestKey.current = crypto.randomUUID(); await camera(back); })}>Ulangi foto</button><button className="button-primary" disabled={busy} onClick={submit}>Simpan absen</button></> : <><button className="button-secondary" disabled={busy} onClick={() => void run(async () => { setBack(!back); await camera(!back); })}>{ready ? "Ganti kamera" : "Buka kamera"}</button><button className="button-primary" disabled={busy || !ready} onClick={take}>Ambil foto</button></>}
      </div>
    </dialog>
  </section>;
}
