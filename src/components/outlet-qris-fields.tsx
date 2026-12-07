"use client";
import Image from "next/image";
import { useRef, useState } from "react";

export function OutletQrisFields({ initialUrl, version = "", onBusy }: { initialUrl?: string; version?: string; onBusy: (busy: boolean) => void }) {
  const [action, setAction] = useState("KEEP"), [image, setImage] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const preview = action === "REMOVE" ? "" : image || initialUrl;
  async function select(file?: File) {
    if (!file) return;
    setError(""); setBusy(true); onBusy(true);
    let url = "";
    try {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5000000) throw Error("Pilih PNG, JPG, atau WebP, maksimal 5 MB.");
      url = URL.createObjectURL(file);
      const source = new window.Image(); source.src = url; await source.decode();
      if (source.naturalWidth < 100 || source.naturalHeight < 100 || source.naturalWidth * source.naturalHeight > 16000000) throw Error("Gunakan gambar yang jelas, minimal 100 × 100 piksel dan maksimal 16 megapiksel.");
      const scale = Math.min(1, 1200 / Math.max(source.naturalWidth, source.naturalHeight));
      const canvas = document.createElement("canvas"); canvas.width = Math.round(source.naturalWidth * scale); canvas.height = Math.round(source.naturalHeight * scale);
      const ctx = canvas.getContext("2d")!; ctx.fillStyle = "white"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/png");
      if (data.length > 660000) throw Error("Gambar terlalu besar. Gunakan gambar QRIS dengan latar polos atau potong bagian di luar kode QR terlebih dahulu.");
      setImage(data); setAction("REPLACE");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Gambar tidak dapat dibaca."); }
    finally { if (url) URL.revokeObjectURL(url); if (input.current) input.current.value = ""; setBusy(false); onBusy(false); }
  }
  return <section className="rounded-2xl border border-emerald-100 bg-emerald-50/40 p-5" aria-label="QRIS Outlet">
    <input type="hidden" name="qrisAction" value={action} /><input type="hidden" name="qrisVersion" value={version} /><input type="hidden" name="qrisImage" value={action === "REPLACE" ? image : ""} />
    <div className="mb-4"><h3 className="font-semibold">QRIS Outlet</h3><p className="mt-1 text-xs leading-5 text-slate-500">Opsional. Ditampilkan pada struk pelanggan untuk pembayaran QRIS outlet ini. Pastikan nama penerima dan kode QR sudah benar.</p></div>
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      <div className="flex h-44 w-44 shrink-0 items-center justify-center rounded-xl border bg-white p-3">
        {preview ? <Image src={preview} alt="Pratinjau QRIS outlet" width={152} height={152} unoptimized className="h-full w-full object-contain" /> : <span className="text-center text-xs text-slate-400">{action === "REMOVE" ? "QRIS akan dihapus setelah disimpan" : "Belum ada QRIS"}</span>}
      </div>
      <div className="space-y-3"><div className="flex flex-wrap gap-2">
        <button type="button" className="button-secondary" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Menyiapkan gambar…" : preview ? "Ganti QRIS" : "Unggah QRIS"}</button>
        {preview && <button type="button" className="button-secondary text-red-700" disabled={busy} onClick={() => { setImage(""); setAction("REMOVE"); setError(""); }}>Hapus QRIS</button>}
        {action !== "KEEP" && <button type="button" className="button-secondary" disabled={busy} onClick={() => { setAction("KEEP"); setImage(""); setError(""); }}>Batalkan perubahan QRIS</button>}
      </div><p className="text-xs leading-5 text-slate-500">PNG, JPG, atau WebP · maksimal 5 MB.<br />Gunakan kode QR yang tajam dengan ruang putih di sekelilingnya.<br />Perubahan berlaku setelah outlet disimpan.</p></div>
    </div>
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Gambar QRIS outlet" className="sr-only" disabled={busy} onChange={event => void select(event.target.files?.[0])} />
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
  </section>;
}
