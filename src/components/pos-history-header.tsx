"use client";
import { useEffect, useState } from "react";
import { UiIcon } from "@/components/ui-icon";
import { PosHistoryDate } from "@/components/pos-history-date";
import { APP_TIME_ZONE } from "@/lib/local-date";
import "@/components/pos-history.css";

export function PosHistoryHeader({ date, draft, details = false, live, userName, outletName, kind = "orders" }: { date: string; draft: boolean; details?: boolean; live: boolean; userName: string; outletName?: string; kind?: "orders" | "expenses" }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    queueMicrotask(tick);
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  const selectedDate = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: APP_TIME_ZONE }).format(new Date(date + "T00:00:00Z"));
  return <section aria-label={kind === "expenses" ? "Informasi riwayat pengeluaran" : "Informasi riwayat pesanan"} className="panel pos-history-header">
    <div className="pos-history-brand"><span className="pos-history-brand-icon"><UiIcon name={kind === "expenses" ? "wallet" : "receipt"} size={23} /></span><div><h2>CORNDOG KANE</h2><p className="pos-history-kicker">{kind === "expenses" ? "RIWAYAT PENGELUARAN" : "RIWAYAT PESANAN"}</p>{outletName && <p className="pos-history-outlet">{outletName}</p>}<span className="pos-history-date-chip"><UiIcon name="calendar" size={13} />{selectedDate}</span></div></div>
    <div className="pos-history-controls">
      <PosHistoryDate date={date} draft={draft} details={details} live={live} kind={kind} />
      <div className="pos-history-clock"><small>Waktu sekarang</small><time dateTime={now?.toISOString()}>{now ? new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone: APP_TIME_ZONE }).format(now).replace(/\./g, ":") : "--:--:--"} WIB</time><span>{now ? new Intl.DateTimeFormat("id-ID", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: APP_TIME_ZONE }).format(now) : ""}</span></div>
      <div className="pos-history-cashier"><span className="pos-history-cashier-avatar">{userName.slice(0, 2).toUpperCase()}</span><small>Akun kasir</small><strong>{userName}</strong></div>
    </div>
  </section>;
}
