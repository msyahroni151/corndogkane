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
  if (!supported) return null;
  return <div className="flex max-w-sm flex-col gap-1 text-xs">
    <button type="button" disabled={pending} className="button-secondary" onClick={async () => {
      setPending(true); setError("");
      try { if (enabled) disableThermalPrinter(); else await connectThermalPrinter(); }
      catch (reason) { if (!(reason instanceof DOMException && reason.name === "NotFoundError")) setError(reason instanceof Error ? reason.message : "Printer belum tersambung."); }
      finally { setPending(false); }
    }}>{pending ? "Menghubungkan..." : enabled ? "Printer Langsung Aktif" : "Sambungkan Printer"}</button>
    {enabled && <span className="text-emerald-700">Sesuai preview · panjang otomatis · ruang sobek 1,5 cm</span>}
    {error && <span role="alert" className="text-red-700">{error}</span>}
  </div>;
}
