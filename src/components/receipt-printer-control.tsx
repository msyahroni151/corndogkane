"use client";
import { useEffect, useState } from "react";
import { connectThermalPrinter, disableThermalPrinter, supportsThermalPrinter, thermalPrinterEnabled } from "@/lib/thermal-printer";
export function ReceiptPrinterControl() {
  const [supported, setSupported] = useState(false), [enabled, setEnabled] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    const update = () => { setSupported(supportsThermalPrinter()); setEnabled(thermalPrinterEnabled()); };
    update(); window.addEventListener("ck:thermal-printer-change", update);
    return () => window.removeEventListener("ck:thermal-printer-change", update);
  }, []);
  return <div className="flex max-w-sm flex-col gap-1 text-xs">
    <button type="button" disabled={pending} className="button-secondary" onClick={async () => {
      setPending(true); setError("");
      try {
        if (!supported) throw Error("Koneksi printer langsung belum didukung browser ini. Untuk RPP02N lewat Bluetooth di laptop, pasangkan printer terlebih dahulu di pengaturan Bluetooth, lalu buka POS menggunakan Chrome atau Edge. Jika tersedia melalui USB, pilih port printer yang sesuai. Chrome Android belum mendukung koneksi serial ini.");
        if (enabled) disableThermalPrinter(); else await connectThermalPrinter(); }
      catch (reason) { if (!(reason instanceof DOMException && reason.name === "NotFoundError")) setError(reason instanceof Error ? reason.message : "Printer belum tersambung."); }
      finally { setPending(false); }
    }}>{pending ? "Menghubungkan..." : enabled ? "Putuskan Printer" : "Sambungkan Printer"}</button>
    {enabled ? <span className="text-emerald-700">Printer dipilih · struk 58 mm</span> : <span className="text-slate-500">Bluetooth / USB · pilih RPP02N pada daftar perangkat</span>}
    {error && <span role="alert" className="text-red-700">{error}</span>}
  </div>;
}
