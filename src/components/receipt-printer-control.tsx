"use client";
import { useEffect, useState } from "react";
import { connectThermalPrinter, sendThermalReceipt, disableThermalPrinter, supportsThermalPrinter, thermalPrinterConnected } from "@/lib/thermal-printer";
export function ReceiptPrinterControl() {
  const [supported, setSupported] = useState(false), [enabled, setEnabled] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    const update = () => { setSupported(supportsThermalPrinter()); setEnabled(thermalPrinterConnected()); };
    update(); window.addEventListener("ck:thermal-printer-change", update);
    return () => window.removeEventListener("ck:thermal-printer-change", update);
  }, []);
  return <div className="flex max-w-sm flex-col gap-1 text-xs">
    <button type="button" disabled={pending} className="button-secondary" onClick={async () => {
      setPending(true); setError("");
      try {
        if (!supported) throw Error("Browser belum mendukung koneksi printer langsung. Gunakan Chrome Android melalui HTTPS dan aktifkan Bluetooth.");
        if (enabled) disableThermalPrinter(); else await connectThermalPrinter(); }
      catch (reason) { if (!(reason instanceof DOMException && reason.name === "NotFoundError")) setError(reason instanceof Error ? reason.message : "Printer belum tersambung."); }
      finally { setPending(false); }
    }}>{pending ? "Menghubungkan..." : enabled ? "Putuskan Printer" : "Sambungkan Printer"}</button>
    {enabled ? <span className="text-emerald-700">Printer tersambung · struk 58 mm</span> : <span className="text-slate-500">Pilih RPP02N · aktifkan Bluetooth printer</span>}
    {enabled && <button type="button" disabled={pending} className="button-secondary" onClick={async () => {
      setPending(true); setError("");
      try { await sendThermalReceipt(new Uint8Array([27,64,...new TextEncoder().encode("CORNDOG KANE\nTES PRINTER\nBluetooth / USB OK\n\n\n")])); }
      catch(reason) { setError(reason instanceof Error ? reason.message : "Tes cetak belum berhasil."); }
      finally { setPending(false); }
    }}>Tes Printer</button>}
    {error && <span role="alert" className="text-red-700">{error}</span>}
  </div>;
}
