"use client";
import { useRef, useState } from "react";

export function AttendanceGps({ latitude, longitude, accuracy }: { latitude: number | null; longitude: number | null; accuracy?: number | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  if (latitude === null || longitude === null || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180)
    return <span className="text-xs text-slate-400">GPS tidak tersedia</span>;
  const coordinates = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(coordinates);
      setMessage("Koordinat tersalin.");
    } catch {
      input.current?.focus();
      input.current?.select();
      setMessage("Koordinat dipilih. Salin melalui menu perangkat atau Ctrl+C.");
    }
  }
  return <div className="max-w-60 space-y-2">
    <p className="text-[10px] text-slate-500">Latitude, Longitude</p>
    <input ref={input} aria-label="Koordinat GPS" readOnly value={coordinates} onFocus={e => e.currentTarget.select()} className="w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 font-mono text-xs" />
    <div className="flex flex-wrap items-center gap-3 text-xs"><button type="button" onClick={copy} aria-label="Salin koordinat GPS" className="font-semibold text-emerald-700 underline underline-offset-2">Salin</button><a href={`https://www.google.com/maps?q=${encodeURIComponent(coordinates)}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-700 underline underline-offset-2">Buka peta</a></div>
    {accuracy != null && Number.isFinite(accuracy) && accuracy >= 0 && <p className="text-[10px] text-slate-500">Akurasi ±{Math.round(accuracy)} m</p>}
    {message && <p role="status" className="text-xs leading-relaxed text-emerald-700">{message}</p>}
  </div>;
}
