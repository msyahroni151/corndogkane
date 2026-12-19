"use client";
import { supportsBluetoothPrinter, bluetoothPrinterConnected, connectBluetoothPrinter, disconnectBluetoothPrinter, writeBluetoothReceipt } from "@/lib/thermal-bluetooth";
const modeKey = "ck:thermal-printer-mode";
const bluetoothMode = () => { try { return localStorage.getItem(modeKey) === "ble"; } catch { return false; } };
export const thermalPrinterUsesText = () => bluetoothMode();
export const thermalPrinterConnected = () => bluetoothMode() ? bluetoothPrinterConnected() : thermalPrinterEnabled();
type SerialPort = {
  writable: WritableStream<Uint8Array> | null;
  open(options: { baudRate: number; flowControl: "none" }): Promise<void>;
  close(): Promise<void>;
};
type Serial = { requestPort(): Promise<SerialPort>; getPorts(): Promise<SerialPort[]> };
const storageKey = "ck:thermal-printer-serial";
let port: SerialPort | undefined;
let busy = false;
const serial = () => (navigator as Navigator & { serial?: Serial }).serial;
export const supportsThermalPrinter = () => typeof navigator !== "undefined" && (!!serial() || supportsBluetoothPrinter());
export const thermalPrinterEnabled = () => { try { return localStorage.getItem(storageKey) === "1"; } catch { return false; } };
export async function connectThermalPrinter() {
  if (busy) throw Error("Tunggu pengiriman struk selesai sebelum mengganti printer.");
  if (supportsBluetoothPrinter() && (/Android/i.test(navigator.userAgent) || !serial())) {
    await connectBluetoothPrinter();
    localStorage.setItem(modeKey, "ble"); localStorage.setItem(storageKey, "1");
    window.dispatchEvent(new Event("ck:thermal-printer-change")); return;
  }
  const api = serial();
  if (!api) throw Error("Cetak Bluetooth langsung ini memerlukan Chrome/Edge di laptop. Browser ini belum mendukung koneksi serial.");
  const chosen = await api.requestPort();
  await chosen.open({ baudRate: 460800, flowControl: "none" });
  try { await chosen.close(); } catch { /* A disconnected port must be selected again. */ }
  disconnectBluetoothPrinter(); localStorage.setItem(modeKey, "serial");
  port = chosen;
  localStorage.setItem(storageKey, "1");
  window.dispatchEvent(new Event("ck:thermal-printer-change"));
}
export function disableThermalPrinter() {
  if (busy) throw Error("Tunggu pengiriman struk selesai sebelum mengganti printer.");
  disconnectBluetoothPrinter(); localStorage.removeItem(modeKey);
  port = undefined; localStorage.removeItem(storageKey);
  window.dispatchEvent(new Event("ck:thermal-printer-change"));
}
export async function sendThermalReceipt(bytes: Uint8Array) {
  if (busy) throw Error("Printer sedang mengirim struk lain. Tunggu sampai selesai.");
  busy = true;
  let target: SerialPort | undefined;
  let writer: WritableStreamDefaultWriter<Uint8Array> | undefined;
  let sent = false;
  try {
    if (bluetoothMode()) { await writeBluetoothReceipt(bytes, () => { sent = true; }); return; }
    const api = serial();
    if (!api) throw Error("Browser belum mendukung printer langsung.");
    target = port;
    if (!target) {
      const granted = await api.getPorts();
      if (granted.length !== 1) throw Error("Pilih kembali printer melalui tombol Sambungkan Printer.");
      target = granted[0]; port = target;
    }
    if (!target.writable) await target.open({ baudRate: 460800, flowControl: "none" });
    if (!target.writable) throw Error("Printer belum siap menerima struk.");
    writer = target.writable.getWriter();
    for (let offset = 0; offset < bytes.length; offset += 512) {
      sent = true;
      await writer.write(bytes.slice(offset, offset + 512));
      // Pace raster data to the small receive buffer of portable 58mm printers.
      if (bytes.length > 8192) await new Promise(resolve => setTimeout(resolve, 40));
    }
  } catch (reason) {
    const detail = reason instanceof Error ? reason.message : "Koneksi printer terputus.";
    throw Error(detail + (sent ? " Sebagian struk mungkin sudah tercetak. Periksa kertas sebelum mencetak ulang." : " Periksa koneksi lalu sambungkan printer kembali."));
  } finally {
    writer?.releaseLock();
    if (target?.writable) await target.close().catch(() => {});
    busy = false;
  }
}
export async function thermalLogo(url: string, imageWidth = 96, maxHeight = 192): Promise<Uint8Array | undefined> {
  if (!url) return;
  try {
    const image = new Image(); image.crossOrigin = "anonymous";
    image.src = url;
    await Promise.race([image.decode(), new Promise((_, reject) => setTimeout(() => reject(Error("Logo timeout")), 3000))]);
    const width = imageWidth, height = Math.max(1, Math.min(maxHeight, Math.round(width * image.naturalHeight / image.naturalWidth)));
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d"); if (!context) return;
    context.fillStyle = "white"; context.fillRect(0, 0, width, height); context.drawImage(image, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data, raster = new Uint8Array(8 + width / 8 * height);
    raster.set([29, 118, 48, 0, width / 8, 0, height % 256, Math.floor(height / 256)]);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (pixels[i] * .299 + pixels[i + 1] * .587 + pixels[i + 2] * .114 < 160) raster[8 + y * width / 8 + Math.floor(x / 8)] |= 128 >> (x % 8);
    }
    return raster;
  } catch { return; }
}
