"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { thermalReceipt } from "@/lib/thermal-receipt";
import { receiptCanvas, rasterReceiptBytes } from "@/lib/receipt-raster";
import { sendThermalReceipt, thermalPrinterEnabled, thermalPrinterUsesText, thermalLogo } from "@/lib/thermal-printer";
import {
  receiptDate,
  receiptMoney,
  type ReceiptData,
  type ReceiptKind,
  type ReceiptSettings,
} from "@/lib/receipt-templates";
import "@/components/receipt-template.css";
export function ReceiptPaper({
  settings: s,
  data,
  kind = "CUSTOMER",
}: {
  settings: ReceiptSettings;
  data: ReceiptData;
  kind?: ReceiptKind;
}) {
  const money = (value: number) => receiptMoney(value, s),
    row = (label: string, value: string, bold = false) => (
      <div className={`receipt-line ${bold ? "receipt-total" : ""}`}>
        <span>{label}</span>
        <span>{value}</span>
      </div>
    ),
    priced = kind === "CUSTOMER",
    summary = data.settlement,
    address = data.outletAddress === undefined ? s.address : data.outletAddress?.trim();
  let logoUrl = s.logoUrl === "/corndog-kane-logo.png" ? s.logoUrl : "";
  try {
    if (new URL(s.logoUrl).protocol === "https:") logoUrl = s.logoUrl;
  } catch {
    // A logo URL may still be incomplete while the editor is typing.
  }
  return (
    <article
      className="kane-receipt"
      style={{ width: s.paperWidth - 8 + "mm" }}
      aria-label="Isi struk"
    >
      <header className="receipt-center">
        {s.showLogo && logoUrl && (
          <Image
            className="receipt-logo"
            src={logoUrl}
            alt="Logo toko"
            width={58}
            height={58}
            unoptimized
          />
        )}
        <h2>{s.brand}</h2>
        {s.showOutlet && data.outlet && <p>{data.outlet}</p>}
        {address && <p className="receipt-small receipt-multiline">{address}</p>}
        {s.phone && <p className="receipt-small">Telp. {s.phone}</p>}
        {s.email && <p className="receipt-small">{s.email}</p>}
        {s.website && <p className="receipt-small">{s.website}</p>}
        {s.headerText && <p className="receipt-multiline receipt-heading">{s.headerText}</p>}
      </header>
      {data.preview && <p className="receipt-preview-mark">PRATINJAU - BUKAN BUKTI PEMBAYARAN</p>}
      <hr />
      {row("Tanggal", receiptDate(data.dateISO, s.dateFormat))}
      {s.showCashier && row("Kasir", data.cashier)}
      <p className="receipt-small">No. {data.orderNumber || data.id}</p>
      {s.showCustomer && data.customer && row("Pelanggan", data.customer)}
      {data.cancelled && <p className="receipt-preview-mark">TRANSAKSI DIBATALKAN</p>}
      <hr />
      {kind === "SETTLEMENT" ? (
        <>
          {summary ? (
            <>
              {row("Jumlah transaksi", String(summary.transactions))}
              {row("Total penjualan", money(summary.total), true)}
              <hr />
              {summary.payments.map((payment) => (
                <div key={payment.method}>{row(payment.method, money(payment.amount))}</div>
              ))}
              <hr />
              {row("Kas seharusnya", money(summary.cashExpected))}
              {row("Kas aktual", money(summary.cashActual))}
              {row("Selisih kas", money(summary.cashActual - summary.cashExpected), true)}
            </>
          ) : (
            <p>Belum ada data rekap kasir.</p>
          )}
        </>
      ) : (
        <>
          {data.items.map((item, index) => (
            <div key={index} className="receipt-item">
              <p className="receipt-item-name">
                {index + 1}. {item.name}
              </p>
              {s.showAddons &&
                item.addons?.map((addon, i) => (
                  <p key={i} className="receipt-small">
                    {addon.name}
                    {priced && addon.unitPrice !== undefined
                      ? " +" + money(addon.unitPrice) + "/pcs"
                      : ""}
                  </p>
                ))}
              {item.notes && (
                <p className="receipt-small receipt-multiline">Catatan: {item.notes}</p>
              )}
              {priced
                ? row(
                    item.quantity + " pcs x " + money(item.price),
                    money(item.quantity * item.price),
                  )
                : row("Jumlah", item.quantity + " pcs", true)}
            </div>
          ))}
          <hr />
          {s.showQuantity &&
            row("Total QTY", data.items.reduce((sum, item) => sum + item.quantity, 0) + " pcs")}
          {priced && (
            <>
              <hr />
              {row(
                "Subtotal",
                money(data.items.reduce((sum, item) => sum + item.quantity * item.price, 0)),
              )}
              {s.showDiscount &&
                !!data.discount &&
                row("Diskon / Promo", "- " + money(data.discount))}
              {s.showTax &&
                typeof data.tax === "number" &&
                row(s.taxLabel || "Pajak", money(data.tax))}
              {row("Total", money(data.total), true)}
              {row("Bayar (" + data.method + ")", money(data.received))}
              {row("Kembali", money(Math.max(0, data.received - data.total)))}
            </>
          )}
        </>
      )}
      {priced && data.method === "QRIS" && !data.cancelled && data.qrisImageUrl && (
        <section className="receipt-center" aria-label="QRIS pembayaran" style={{ breakInside: "avoid", marginTop: "3mm" }}>
          <hr /><p><strong>Pembayaran QRIS</strong></p>
          <Image src={data.qrisImageUrl} alt="Kode QRIS outlet" width={160} height={160} unoptimized loading="eager" style={{ display: "block", width: "40mm", height: "auto", maxWidth: "100%", margin: "2mm auto", objectFit: "contain" }} />
          <p className="receipt-small">{data.outlet}</p>
          <p className="receipt-small">Pastikan penerima dan nominal sesuai.</p>
        </section>
      )}
      {s.showLoyalty && typeof data.loyaltyEarned === "number" && (
        <p className="receipt-small receipt-center">Poin diperoleh: {data.loyaltyEarned}</p>
      )}
      {s.showLoyalty && typeof data.loyaltyBalance === "number" && (
        <p className="receipt-small receipt-center">Total poin: {data.loyaltyBalance}</p>
      )}
      {(s.customLabel1 || s.customLabel2) && <hr />}
      {s.customLabel1 && row(s.customLabel1, s.customValue1)}
      {s.customLabel2 && row(s.customLabel2, s.customValue2)}
      {s.footerText && (
        <>
          <hr />
          <p className="receipt-center receipt-multiline">{s.footerText}</p>
        </>
      )}
    </article>
  );
}
export function PrintableReceipt({
  settings,
  data,
  kind = "CUSTOMER",
  printKey,
}: {
  settings: ReceiptSettings;
  data: ReceiptData;
  kind?: ReceiptKind;
  printKey: string;
}) {
  const ref = useRef<HTMLDivElement>(null),
    printed = useRef(""),
    [error, setError] = useState(""),
    [status, setStatus] = useState(""),
    [retry, setRetry] = useState(0);
  const job = useRef({ settings, data, kind });
  job.current = { settings, data, kind };
  useEffect(() => {
    const { settings, data, kind } = job.current;
    if (printed.current === printKey || !ref.current) return;
    setError("");
    setStatus("Menyiapkan struk…");
    let cancelled = false;
    async function print() {
      const element = ref.current;
      if (!element) return;
      if (thermalPrinterEnabled()) {
        const article = element.querySelector<HTMLElement>("article");
        if (!article) throw Error("Pratinjau struk belum siap.");
        let bytes: Uint8Array;
        if (thermalPrinterUsesText()) {
          // Keep the printer's text engine for BLE; only logo and QRIS remain small images.
          const logo = settings.showLogo ? await thermalLogo(settings.logoUrl) : undefined;
          const qr = data.method === "QRIS" && kind === "CUSTOMER" && data.qrisImageUrl
            ? await thermalLogo(data.qrisImageUrl, 256, 512) : undefined;
          if (data.method === "QRIS" && kind === "CUSTOMER" && data.qrisImageUrl && !qr)
            throw Error("Gambar QRIS gagal dimuat. Cetak ulang setelah koneksi tersedia.");
          bytes = thermalReceipt(settings, data, kind, logo, qr);
        } else {
          const canvas = await receiptCanvas(article, settings.paperWidth);
          bytes = rasterReceiptBytes(canvas);
        }
        if (cancelled) return;
        if (cancelled || printed.current === printKey) return;
        printed.current = printKey;
        setStatus("Mengirim struk ke printer…");
        await sendThermalReceipt(bytes);
        if (!cancelled) setStatus("Data struk terkirim. Periksa hasil pada printer.");
        return;
      }
      const qr = element.querySelector<HTMLImageElement>('img[alt="Kode QRIS outlet"]');
      if (qr) { await qr.decode(); if (!qr.naturalWidth) throw Error("QRIS gagal dimuat. Coba cetak kembali dari riwayat pesanan."); }
      await Promise.race([
        Promise.all(
          [...element.querySelectorAll("img")].map((img) => img.decode?.().catch(() => {})),
        ),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
      if (document.fonts) await document.fonts.ready;
      if (cancelled) return;
      const measure = document.createElement("div");
      measure.style.cssText =
        "position:absolute;left:-10000px;top:0;visibility:hidden;width:" +
        (settings.paperWidth - 8) +
        "mm";
      const clone = element.querySelector("article")!.cloneNode(true) as HTMLElement;
      clone.style.maxWidth = "none";
      measure.append(clone);
      document.body.append(measure);
      const height = Math.max(
        60,
        Math.ceil((measure.getBoundingClientRect().height * 25.4) / 96) + 10,
      );
      measure.remove();
      let style = document.getElementById("kane-receipt-page-style") as HTMLStyleElement | null;
      if (!style) {
        style = document.createElement("style");
        style.id = "kane-receipt-page-style";
        document.head.append(style);
      }
      style.textContent =
        "@page { size: " +
        settings.paperWidth +
        "mm " +
        height +
        "mm; margin:0; } @media print { html,body { display:block!important; position:static!important; margin:0!important; padding:0!important; min-height:0!important; height:auto!important; overflow:visible!important; transform:none!important; zoom:1!important; } body > #pos-print-receipt { display:flow-root!important; position:static!important; min-height:0!important; height:auto!important; break-before:auto!important; break-after:auto!important; box-sizing:border-box!important; width:" +
        settings.paperWidth +
        "mm!important;max-width:none!important;margin:0!important;padding:4mm!important; } }";
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      if (!cancelled && printed.current !== printKey) { printed.current = printKey; window.print(); setStatus(""); }
    }
    print().catch((reason) => {
      printed.current = "";
      if (!cancelled) { setStatus(""); setError(reason instanceof Error ? reason.message : "Struk belum dapat dicetak. Periksa koneksi printer dan coba kembali."); }
    });
    return () => {
      cancelled = true;
    };
  }, [printKey, retry]);
  return (
    <>
      {status && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{status}</p>}
      {error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700"><p>{error}</p><p className="mt-2 text-xs">Transaksi sudah disimpan. Periksa kertas sebelum mencetak ulang; tidak perlu menyimpan pesanan lagi.</p><button type="button" className="button-secondary mt-3" onClick={() => setRetry(value => value + 1)}>Cetak Ulang</button></div>}
      {createPortal(
        <div ref={ref} id="pos-print-receipt" className="pos-print-receipt">
          <ReceiptPaper settings={settings} data={data} kind={kind} />
        </div>,
        document.body,
      )}
    </>
  );
}
