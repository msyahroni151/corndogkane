"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import "./request-notifications.css";
type Notifications = { enabled: boolean; items: { key: string; label: string; count: number; href: string }[] };
export function RequestNotifications({ initial }: { initial: Notifications }) {
  const [data, setData] = useState(initial), [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null), id = useId(), pathname = usePathname();
  const total = data.items.reduce((sum, item) => sum + item.count, 0);
  useEffect(() => { setData(initial); }, [initial]);
  useEffect(() => {
    if (!initial.enabled) return;
    let disposed = false, pending = false;
    const controller = new AbortController();
    const refresh = async () => {
      if (pending || document.visibilityState === "hidden") return;
      pending = true;
      try {
        const response = await fetch("/api/notifications/requests", { cache: "no-store", signal: controller.signal });
        if (response.ok) { const updated = await response.json(); if (!disposed) setData(updated); }
        else if (response.status === 401 && !disposed) setData({ enabled: false, items: [] });
      } catch {} finally { pending = false; }
    };
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh); document.addEventListener("visibilitychange", refresh);
    return () => { disposed = true; controller.abort(); clearInterval(timer); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [pathname, initial.enabled]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); root.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  if (!data.enabled) return null;
  return <div className="request-notifications" ref={root}>
    <button type="button" className="request-notifications-trigger" aria-label={`Notifikasi pengajuan, ${total} menunggu`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
      {total > 0 && <span className="request-notifications-badge">{total > 99 ? "99+" : total}</span>}
    </button>
    {open && <section id={id} aria-label="Notifikasi pengajuan" className="request-notifications-panel">
      <header><strong>Pengajuan menunggu</strong><span>{total} pengajuan</span></header>
      {!total && <p className="request-notifications-empty">Semua pengajuan sudah diperiksa.</p>}
      {data.items.map(item => <Link key={item.key} href={item.href} prefetch={false} onClick={() => setOpen(false)}><span>{item.label}<small>{item.count ? "Perlu diperiksa" : "Tidak ada pengajuan menunggu"}</small></span><b>{item.count}</b></Link>)}
    </section>}
  </div>;
}
