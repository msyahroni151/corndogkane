"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useCloseFormDialog } from "@/components/form-dialog";
import { notifySuccess } from "@/components/notification-toasts";
import { UiIcon } from "@/components/ui-icon";
import { rupiah } from "@/lib/money";
type ExpenseRequest = { key: string; outletId: string; date: string; description: string; amount: number; photo: string };
export function PosExpenseForm({ outletId, date, userId }: { outletId: string; date: string; userId: string }) {
  const close = useCloseFormDialog(), router = useRouter(), storageKey = "ck:pos-expense-pending:" + userId;
  const [description, setDescription] = useState(""), [amount, setAmount] = useState(""), [photo, setPhoto] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false), [ready, setReady] = useState(false), [opening, setOpening] = useState(false), [busy, setBusy] = useState(false), [blocked, setBlocked] = useState(false), [error, setError] = useState(""), [retry, setRetry] = useState(false);
  const stream = useRef<MediaStream | null>(null), video = useRef<HTMLVideoElement>(null), mounted = useRef(true), sending = useRef(false), requestKey = useRef(""), attempt = useRef<ExpenseRequest | null>(null);
  function stop() { stream.current?.getTracks().forEach(track => track.stop()); stream.current = null; setReady(false); }
  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    const recover = async () => {
      try {
        const stored = localStorage.getItem(storageKey);
        if (!stored) return;
        const body = JSON.parse(stored) as ExpenseRequest;
        if (!body.key || typeof body.photo !== "string") throw Error("Data pengeluaran tertunda tidak dapat dibaca. Periksa riwayat sebelum mencatat ulang.");
        setBusy(true);
        const response = await fetch("/api/pos/expenses?key=" + encodeURIComponent(body.key), { cache: "no-store" });
        if (cancelled) return;
        if (response.ok) { localStorage.removeItem(storageKey); notifySuccess("Pengeluaran sebelumnya sudah tersimpan. Tidak dibuat ulang."); close?.(); router.refresh(); return; }
        if (response.status !== 404) throw Error("Status pengeluaran belum bisa diperiksa. Periksa koneksi dan buka form kembali.");
        if (body.outletId !== outletId || body.date !== date) throw Error("Masih ada pengeluaran tertunda pada outlet atau tanggal lain. Buka kembali outlet dan tanggal tersebut untuk melanjutkan.");
        attempt.current = body; requestKey.current = body.key; setDescription(body.description); setAmount(String(body.amount)); setPhoto(body.photo); setRetry(true); setError("Pengeluaran sebelumnya belum tercatat. Klik Simpan untuk mencoba ulang tanpa menggandakan catatan.");
      } catch (reason) { if (!cancelled) { setBlocked(true); setError(reason instanceof Error ? reason.message : "Status pengeluaran belum dapat diperiksa."); } }
      finally { if (!cancelled) setBusy(false); }
    };
    void recover();
    return () => { cancelled = true; mounted.current = false; stream.current?.getTracks().forEach(track => track.stop()); };
  }, [storageKey, outletId, date, close, router]);
  async function openCamera() {
    setError(""); setOpening(true); setCameraOpen(true); stop();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error("Kamera tidak tersedia. Gunakan Chrome dengan HTTPS atau localhost.");
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
      if (!mounted.current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      if (video.current) { video.current.srcObject = media; await video.current.play(); }
    } catch { if (mounted.current) { stop(); setCameraOpen(false); setError("Kamera belum dapat dibuka. Izinkan akses kamera lalu klik Foto Bukti kembali."); } }
    finally { if (mounted.current) setOpening(false); }
  }
  function takePhoto() {
    const v = video.current;
    if (!v?.videoWidth || !ready) return;
    const scale = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight)), canvas = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
    let quality = 0.86, jpeg = canvas.toDataURL("image/jpeg", quality);
    while (jpeg.length > 260000 && quality > 0.36) { quality -= 0.1; jpeg = canvas.toDataURL("image/jpeg", quality); }
    if (jpeg.length > 260000) { setError("Foto terlalu besar. Ambil ulang dengan jarak yang lebih dekat."); return; }
    setPhoto(jpeg); stop(); setCameraOpen(false); setError("");
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (sending.current || blocked) return;
    if (description.trim().length < 3 || !Number.isSafeInteger(Number(amount)) || Number(amount) < 1 || Number(amount) > 1000000000) { setError("Lengkapi keterangan dan nominal pengeluaran."); return; }
    sending.current = true; setBusy(true); setError(""); stop(); setCameraOpen(false);
    try {
      if (!requestKey.current) requestKey.current = crypto.randomUUID();
      const body = attempt.current || { key: requestKey.current, outletId, date, description: description.trim(), amount: Number(amount), photo };
      localStorage.setItem(storageKey, JSON.stringify(body)); attempt.current = body; setRetry(true);
      const response = await fetch("/api/pos/expenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) {
        if (response.status >= 400 && response.status < 500) { localStorage.removeItem(storageKey); attempt.current = null; requestKey.current = ""; setRetry(false); }
        throw Error(result.error || "Pengeluaran belum tersimpan. Coba ulang data yang sama.");
      }
      localStorage.removeItem(storageKey); attempt.current = null; notifySuccess("Pengeluaran berhasil disimpan."); close?.(); router.refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Pengeluaran belum dapat dikonfirmasi. Klik Simpan untuk mencoba ulang."); }
    finally { sending.current = false; if (mounted.current) setBusy(false); }
  }
  const locked = busy || blocked || retry;
  return <form className="space-y-5 p-5 sm:p-6" aria-busy={busy} onSubmit={submit}>
    <label className="field">Keterangan pengeluaran <span className="sr-only">wajib</span><textarea name="description" aria-label="Keterangan pengeluaran" required minLength={3} maxLength={500} rows={3} placeholder="Contoh: pembelian gas atau galon" disabled={locked} value={description} onChange={event => setDescription(event.target.value)} /></label>
    <label className="field">Nominal pengeluaran (Rp)<input name="amount" aria-label="Nominal pengeluaran" inputMode="numeric" required placeholder="Rp 0" maxLength={17} disabled={locked} value={amount ? Number(amount).toLocaleString("id-ID") : ""} onChange={event => setAmount(event.target.value.replace(/[^0-9]/g, "").slice(0, 10))} /><small className="text-xs font-normal text-slate-500">{amount ? rupiah(Number(amount)) : "Masukkan nominal yang benar-benar dibayarkan."}</small></label>
    <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Foto bukti pengeluaran <span className="font-normal text-slate-500">(opsional)</span></h3><span className="text-[11px] text-slate-500">Boleh disimpan tanpa foto bukti</span></div>
      {cameraOpen ? <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950"><video ref={video} autoPlay muted playsInline aria-label="Kamera bukti pengeluaran" onLoadedMetadata={() => setReady(true)} className="max-h-[36dvh] w-full object-contain" /><div className="flex justify-end gap-2 bg-white p-3"><button type="button" className="button-secondary" onClick={() => { stop(); setCameraOpen(false); }}>Batal foto</button><button type="button" className="button-primary" disabled={opening || !ready} onClick={takePhoto}>{opening ? "Menyiapkan kamera…" : "Ambil Foto"}</button></div></div> : photo ? <div className="flex items-center gap-4 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3"><Image src={photo} alt="Pratinjau bukti pengeluaran" width={112} height={90} unoptimized className="h-24 w-28 rounded-xl object-contain bg-white" /><div className="min-w-0"><p className="text-sm font-semibold text-emerald-800">Foto bukti siap</p><p className="mt-1 text-xs text-slate-500">Ikut tersimpan bersama pengeluaran.</p><button type="button" className="mt-2 text-xs font-semibold text-emerald-700" disabled={locked} onClick={() => void openCamera()}>Foto ulang</button><button type="button" className="ml-3 text-xs font-semibold text-slate-500" disabled={locked} onClick={() => setPhoto("")}>Hapus foto</button></div></div> : <button type="button" disabled={locked || opening} onClick={() => void openCamera()} className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50/40 p-6 text-emerald-800 hover:bg-emerald-50"><UiIcon name="camera" size={26} /><span className="text-sm font-semibold">Foto Bukti</span><small className="text-xs font-normal text-slate-500">Buka kamera untuk memfoto nota atau bukti pembayaran</small></button>}
    </section>
    {error && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className="button-secondary" disabled={busy} onClick={() => close?.()}>Batal</button><button type="submit" className="button-primary" disabled={busy || blocked}>{busy ? "Menyimpan…" : retry ? "Simpan ulang" : "Simpan Pengeluaran"}</button></div>
  </form>;
}
