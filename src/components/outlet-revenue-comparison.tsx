"use client";
import { useEffect, useState } from "react";
import { compareOutletRevenue, monthLabel, previousMonth, type RevenueData, type RevenueStat } from "@/lib/outlet-revenue-comparison";
import { OutletOwnershipBadge } from "@/components/outlet-ownership-badge";
import { outletOwnershipOptions } from "@/lib/outlet-ownership";
import "./outlet-revenue-comparison.css";
const money = (n: number | null) => n === null ? "—" : "Rp " + Math.round(n).toLocaleString("id-ID");
export function OutletRevenueComparison({ today }: { today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7)), [compare, setCompare] = useState(previousMonth(today.slice(0, 7)));
  const [outletId, setOutletId] = useState(""), [ownership, setOwnership] = useState(""), [includeInactive, setIncludeInactive] = useState(false), [mode, setMode] = useState("month"), [sameDays, setSameDays] = useState(true), [cutoff, setCutoff] = useState(Number(today.slice(-2)));
  const [data, setData] = useState<RevenueData | null>(null), [busy, setBusy] = useState(true), [error, setError] = useState(""), [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!month || !compare || month === compare) return;
    const controller = new AbortController();
    async function load() {
      setBusy(true); setError("");
      try { const response = await fetch("/api/dashboard/outlet-revenue?" + new URLSearchParams({ month, compare }), { cache: "no-store", signal: controller.signal }); const body = await response.json(); if (!response.ok) throw Error(body.error || "Rekap belum dapat dimuat."); if (!controller.signal.aborted) setData(body); }
      catch (e) { if (!controller.signal.aborted) { setData(null); setError(e instanceof Error ? e.message : "Rekap belum dapat dimuat."); } }
      finally { if (!controller.signal.aborted) setBusy(false); }
    }
    void load(); return () => controller.abort();
  }, [month, compare, retry]);
  const ready = !busy && data?.months[0] === month && data?.months[1] === compare;
  const result = ready && data ? compareOutletRevenue(data, { outletId, ownership, includeInactive, cutoff: sameDays ? cutoff : 31 }) : null;
  const safeLabel = (value: string, fallback: string) => { try { return monthLabel(value); } catch { return fallback; } };
  const labels = [safeLabel(month, "Bulan utama"), safeLabel(compare, "Pembanding")];
  const selectedOutlets = (data?.outlets || []).filter(o => (includeInactive || (o.active && !o.closed)) && (!ownership || o.ownershipType === ownership));
  const a = result?.summaries[0], b = result?.summaries[1];
  return <section className="panel revenue-comparison" aria-label="Rekapitulasi Avg Omzet">
    <header className="revenue-heading"><div><p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Analisis outlet</p><h2 className="mt-1 text-xl font-bold">Rekapitulasi Avg Omzet</h2><p className="mt-1 text-xs text-slate-500">Bandingkan rata-rata omzet outlet antarbulan, sampai rincian per hari.</p></div><button className="button-secondary" disabled={busy} onClick={() => setRetry(n => n + 1)}>Perbarui data</button></header>
    <div className="revenue-filters">
      <label className="field">Bulan utama<input type="month" aria-label="Bulan utama omzet" value={month} min="2000-01" max="2100-12" onChange={e => setMonth(e.target.value)} /></label>
      <label className="field">Bulan pembanding<input type="month" aria-label="Bulan pembanding omzet" value={compare} min="2000-01" max="2100-12" onChange={e => setCompare(e.target.value)} /></label>
      <label className="field">Jenis outlet<select aria-label="Jenis outlet omzet" value={ownership} onChange={e => { setOwnership(e.target.value); setOutletId(""); }}><option value="">Semua jenis</option>{outletOwnershipOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
      <label className="field">Outlet<select aria-label="Outlet omzet" value={outletId} onChange={e => setOutletId(e.target.value)}><option value="">Semua outlet</option>{selectedOutlets.map(o => <option key={o.id} value={o.id}>{o.name}{!o.active || o.closed ? " · nonaktif" : ""}</option>)}</select></label>
    </div>
    <div className="revenue-options"><label><input type="checkbox" checked={sameDays} onChange={e => setSameDays(e.target.checked)} /> Samakan rentang tanggal</label>{sameDays && <label>Sampai tanggal <select aria-label="Batas tanggal perbandingan" value={cutoff} onChange={e => setCutoff(Number(e.target.value))}>{Array.from({ length: 31 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}</select></label>}<label><input type="checkbox" checked={includeInactive} onChange={e => { setIncludeInactive(e.target.checked); setOutletId(""); }} /> Sertakan outlet nonaktif</label><div className="revenue-tabs" aria-label="Tampilan rekap omzet">{[["month", "Bulanan"], ["day", "Harian"]].map(([key, label]) => <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key)}>{label}</button>)}</div></div>
    {(!month || !compare || month === compare) ? <p role="alert" className="revenue-message">Pilih dua bulan berbeda untuk membandingkan omzet.</p> : error ? <p role="alert" className="revenue-message text-red-700">{error}</p> : !result || !a || !b ? <p role="status" className="revenue-message">Memuat rekap omzet…</p> : <>
      <div className="revenue-chart-heading"><h3 className="font-bold">{mode === "day" ? "Rata-rata omzet harian seluruh outlet terpilih" : "Perbandingan rata-rata omzet per outlet"}</h3><div className="revenue-series"><span><i />{labels[0]}</span><span><i />{labels[1]}</span></div></div>
      {a.days || b.days ? mode === "day" ? <DailyChart points={result.days} labels={labels} /> : <div className="revenue-bars" role="img" aria-label="Grafik rata-rata omzet bulanan per outlet">{result.rows.map(row => { const max = Math.max(1, ...result.rows.flatMap(r => [r.a.average || 0, r.b.average || 0])); return <div className="revenue-bar-row" key={row.outlet.id}><div className="revenue-bar-name"><strong>{row.outlet.name}</strong>{row.outlet.active && !row.outlet.closed && <OutletOwnershipBadge value={row.outlet.ownershipType} />}</div><div>{[row.a, row.b].map((s, i) => <div className="revenue-bar-track" key={i} title={`${row.outlet.name} · ${labels[i]} · ${money(s.average)}`}><div className={`revenue-bar-fill series-${i}`} style={{ width: `${(s.average || 0) / max * 100}%` }} /><span>{money(s.average)}</span></div>)}</div></div>; })}</div> : <p className="revenue-message">Belum ada rekap final pada pilihan ini. Coba bulan atau outlet lain.</p>}
    </>}
  </section>;
}
function DailyChart({ points, labels }: { points: { day: number; a: RevenueStat; b: RevenueStat }[]; labels: string[] }) {
  const max = Math.max(1, ...points.flatMap(p => [p.a.average || 0, p.b.average || 0])), width = 760, height = 210;
  const x = (i: number) => 8 + i / Math.max(1, points.length - 1) * (width - 16), y = (n: number) => height - 10 - n / max * (height - 20);
  const paths = (["a", "b"] as const).map(key => { let connected = false; return points.map((p, i) => { const n = p[key].average; if (n === null) { connected = false; return ""; } const s = `${connected ? "L" : "M"}${x(i)},${y(n)}`; connected = true; return s; }).join(" "); });
  return <div className="revenue-line-chart" role="img" aria-label="Grafik perbandingan rata-rata omzet harian, titik kosong berarti belum ada rekap"><div className="revenue-y-labels">{[1, .75, .5, .25, 0].map(v => <span key={v}>{(max * v).toLocaleString("id-ID", { notation: "compact", maximumFractionDigits: 1 })}</span>)}</div><div className="min-w-0 flex-1"><svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">{[0, .25, .5, .75, 1].map(v => <line key={v} x1="0" x2={width} y1={y(v * max)} y2={y(v * max)} stroke="#e4ebe6" strokeDasharray="4 4" />)}{paths.map((path, i) => <path key={i} d={path} fill="none" stroke={i ? "#c89a45" : "#35745c"} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />)}{points.flatMap((p, i) => ([p.a, p.b]).map((s, k) => s.average === null ? null : <circle key={`${i}:${k}`} cx={x(i)} cy={y(s.average)} r="3" fill={k ? "#c89a45" : "#35745c"}><title>{`Tanggal ${p.day} · ${labels[k]} · ${money(s.average)} · ${s.days} outlet`}</title></circle>))}</svg><div className="revenue-x-labels">{points.filter((_, i) => i === 0 || i === points.length - 1 || (i + 1) % 7 === 0).map(p => <span key={p.day}>{p.day}</span>)}</div></div></div>;
}
