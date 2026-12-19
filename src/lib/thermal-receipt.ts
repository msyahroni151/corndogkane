import { receiptDate, receiptMoney, type ReceiptData, type ReceiptKind, type ReceiptSettings } from "@/lib/receipt-templates";

// Font A stays 12 x 24 dots regardless of the number of order lines.
export function thermalReceipt(settings: ReceiptSettings, data: ReceiptData, kind: ReceiptKind = "CUSTOMER", logo?: Uint8Array, qris?: Uint8Array) {
  const headDots = settings.paperWidth === 58 ? 384 : 576;
  // Leave one character clear of the head's edge to avoid firmware auto-wrap.
  const columns = headDots / 12 - 1;
  const bytes: number[] = [];
  const command = (...values: number[]) => bytes.push(...values);
  const clean = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e\n]/g, " ");
  function line(value: string) {
    bytes.push(...Array.from(value, c => c.charCodeAt(0)), 10);
  }
  function wrapped(value: string, limit: number) {
    const lines: string[] = [];
    for (const paragraph of clean(value).split("\n")) {
      let current = "";
      for (let word of paragraph.split(/\s+/).filter(Boolean)) {
        if (current && current.length + word.length + 1 > limit) { lines.push(current); current = ""; }
        while (word.length > limit) {
          if (current) { lines.push(current); current = ""; }
          lines.push(word.slice(0, limit)); word = word.slice(limit);
        }
        if (word) current += (current ? " " : "") + word;
      }
      lines.push(current);
    }
    return lines;
  }
  function text(value: string, centered = false, limit = columns) {
    command(27, 97, centered ? 1 : 0);
    for (const valueLine of wrapped(value, limit)) line(valueLine);
  }
  function row(label: string, value: string, bold = false) {
    const left = clean(label).replace(/\s+/g, " "), right = clean(value).replace(/\s+/g, " ");
    command(27, 97, 0, 27, 69, bold ? 1 : 0);
    const sameLine = left.length + right.length + 1 <= columns;
    if (!sameLine) text(left);
    else bytes.push(...Array.from(left, c => c.charCodeAt(0)));
    if (right.length <= columns) {
      // Absolute dot position preserves right alignment; word wrapping must not
      // collapse padding between the label/quantity and the amount.
      const position = (columns - right.length) * 12;
      command(27, 36, position % 256, Math.floor(position / 256));
      line(right);
    } else text(right);
    command(27, 69, 0);
  }
  function box(value: string) {
    command(27, 97, 0);
    line("+" + "-".repeat(columns - 2) + "+");
    for (const content of wrapped(value, columns - 4)) {
      const gap = columns - 2 - content.length;
      line("|" + " ".repeat(Math.floor(gap / 2)) + content + " ".repeat(Math.ceil(gap / 2)) + "|");
    }
    line("+" + "-".repeat(columns - 2) + "+");
  }
  const rule = () => text("-".repeat(columns));
  const money = (value: number) => receiptMoney(value, settings);
  command(27, 64, 28, 46, 27, 77, 0, 29, 33, 0, 27, 32, 0,
    29, 80, 203, 203, 29, 76, 0, 0, 29, 87, headDots % 256, Math.floor(headDots / 256), 27, 51, 30);
  if (logo) { command(27, 97, 1); bytes.push(...logo); command(10); }
  command(27, 69, 1, 29, 33, 16); text(settings.brand, true, Math.floor(columns / 2)); command(29, 33, 0, 27, 69, 0);
  if (settings.showOutlet && data.outlet) text(data.outlet, true);
  const address = data.outletAddress === undefined ? settings.address : data.outletAddress?.trim();
  if (address) text(address, true);
  if (settings.phone) text("Telp. " + settings.phone, true);
  if (settings.email) text(settings.email, true);
  if (settings.website) text(settings.website, true);
  if (settings.headerText) text(settings.headerText, true);
  if (data.preview) box("PRATINJAU - BUKAN BUKTI\nPEMBAYARAN");
  if (data.cancelled) box("TRANSAKSI DIBATALKAN");
  rule(); row("Tanggal", receiptDate(data.dateISO, settings.dateFormat));
  if (settings.showCashier) row("Kasir", data.cashier);
  text("No. " + (data.orderNumber || data.id));
  if (settings.showCustomer && data.customer) row("Pelanggan", data.customer);
  rule();
  if (kind === "SETTLEMENT") {
    const summary = data.settlement;
    if (summary) {
      row("Jumlah transaksi", String(summary.transactions)); row("Total penjualan", money(summary.total), true);
      for (const payment of summary.payments) row(payment.method, money(payment.amount));
      rule(); row("Kas seharusnya", money(summary.cashExpected)); row("Kas aktual", money(summary.cashActual)); row("Selisih kas", money(summary.cashActual - summary.cashExpected), true);
    } else text("Belum ada data rekap kasir.");
  } else {
    data.items.forEach((item, index) => {
      command(27, 69, 1); text(`${index + 1}. ${item.name}`); command(27, 69, 0);
      if (settings.showAddons) for (const addon of item.addons || []) text(addon.name + (kind === "CUSTOMER" && addon.unitPrice !== undefined ? " +" + money(addon.unitPrice) + "/pcs" : ""));
      if (item.notes) text("Catatan: " + item.notes);
      if (kind === "CUSTOMER") row(`${item.quantity} pcs x ${money(item.price)}`, money(item.quantity * item.price));
      else row("Jumlah", `${item.quantity} pcs`, true);
      command(27, 74, 12);
    });
    rule();
    if (settings.showQuantity) row("Total QTY", data.items.reduce((sum, item) => sum + item.quantity, 0) + " pcs");
    if (kind === "CUSTOMER") {
      rule(); row("Subtotal", money(data.items.reduce((sum, item) => sum + item.quantity * item.price, 0)));
      if (settings.showDiscount && data.discount) row("Diskon / Promo", "- " + money(data.discount));
      if (settings.showTax && typeof data.tax === "number") row(settings.taxLabel || "Pajak", money(data.tax));
      row("Total", money(data.total), true); row("Bayar (" + data.method + ")", money(data.received)); row("Kembali", money(Math.max(0, data.received - data.total)));
    }
  }
  if (qris && data.method === "QRIS" && kind === "CUSTOMER") {
    rule(); text("Scan QRIS untuk pembayaran", true);
    command(27, 97, 1); bytes.push(...qris); command(10);
    text(data.outlet, true); text("Pastikan penerima dan nominal sesuai.", true);
  }
  if (settings.showLoyalty && typeof data.loyaltyEarned === "number") row("Poin diperoleh", String(data.loyaltyEarned));
  if (settings.showLoyalty && typeof data.loyaltyBalance === "number") row("Total poin", String(data.loyaltyBalance));
  if (settings.customLabel1 || settings.customLabel2) rule();
  if (settings.customLabel1) row(settings.customLabel1, settings.customValue1);
  if (settings.customLabel2) row(settings.customLabel2, settings.customValue2);
  if (settings.footerText) { rule(); text(settings.footerText, true); }
  // Feed 120 dots (~15 mm at 203 dpi), independent of receipt length. No cut/form feed.
  command(27, 97, 0, 27, 74, 120);
  return new Uint8Array(bytes);
}
