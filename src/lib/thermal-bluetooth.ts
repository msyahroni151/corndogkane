"use client";
type Characteristic = { uuid: string; properties: { write: boolean; writeWithoutResponse: boolean }; writeValueWithoutResponse(value: Uint8Array): Promise<void>; writeValueWithResponse(value: Uint8Array): Promise<void> };
type Server = { connected: boolean; connect(): Promise<Server>; disconnect(): void; getPrimaryService(uuid: string | number): Promise<{ getCharacteristics(): Promise<Characteristic[]> }> };
type Device = { id: string; name?: string; gatt?: Server; addEventListener(type: string, listener: () => void): void; removeEventListener(type: string, listener: () => void): void };
type Bluetooth = { requestDevice(options: { filters: { namePrefix: string }[]; optionalServices: (number | string)[] }): Promise<Device> };
const profiles: { service: string | number; write: string }[] = [
  { service: 0xff00, write: "0000ff02-0000-1000-8000-00805f9b34fb" },
  { service: 0xffe0, write: "0000ffe1-0000-1000-8000-00805f9b34fb" },
  { service: 0x18f0, write: "00002af1-0000-1000-8000-00805f9b34fb" },
  { service: 0xae30, write: "0000ae01-0000-1000-8000-00805f9b34fb" },
  { service: "49535343-fe7d-4ae5-8fa9-9fafd205e455", write: "49535343-8841-43f4-a8d4-ecbe34729bb3" },
  { service: "6e400001-b5a3-f393-e0a9-e50e24dcca9e", write: "6e400002-b5a3-f393-e0a9-e50e24dcca9e" },
];
let device: Device | undefined, characteristic: Characteristic | undefined;
const changed = () => window.dispatchEvent(new Event("ck:thermal-printer-change"));
const disconnected = () => { characteristic = undefined; changed(); };
export const supportsBluetoothPrinter = () => typeof navigator !== "undefined" && !!(navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
export const bluetoothPrinterConnected = () => !!device?.gatt?.connected && !!characteristic;
export function disconnectBluetoothPrinter() { device?.removeEventListener("gattserverdisconnected", disconnected); device?.gatt?.disconnect(); device = undefined; characteristic = undefined; }
export async function connectBluetoothPrinter() {
  const api = (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
  if (!api || !window.isSecureContext) throw Error("Buka POS melalui HTTPS di Chrome Android dan aktifkan Bluetooth tablet.");
  const selected = await api.requestDevice({ filters: [{ namePrefix: "RPP" }, { namePrefix: "EPX" }, { namePrefix: "EP58" }], optionalServices: profiles.map(profile => profile.service) });
  if (!selected.gatt) throw Error("Printer tidak menyediakan koneksi BLE.");
  let found: Characteristic | undefined;
  try {
    disconnectBluetoothPrinter();
    const server = await selected.gatt.connect();
    for (const profile of profiles) {
      try {
        const service = await server.getPrimaryService(profile.service);
        const items = await service.getCharacteristics();
        found = items.find(item => item.uuid.toLowerCase() === profile.write && (item.properties.write || item.properties.writeWithoutResponse));
        if (found) break;
      } catch { if (!server.connected) throw Error("Koneksi Bluetooth terputus. Dekatkan printer lalu sambungkan ulang."); }
    }
    if (!found) throw Error("Layanan cetak BLE printer ini belum dikenali. Printer terdeteksi, tetapi belum dapat menerima struk dari Chrome.");
    device = selected; characteristic = found;
    device.addEventListener("gattserverdisconnected", disconnected);
  } catch (error) { selected.gatt.disconnect(); throw error; }
}
export async function writeBluetoothReceipt(bytes: Uint8Array, onWrite: () => void) {
  const target = characteristic;
  if (!target || !bluetoothPrinterConnected()) throw Error("Bluetooth printer terputus. Klik Sambungkan Printer kembali.");
  // 20-byte ATT payload works with printers that negotiate only the minimum BLE MTU.
  for (let offset = 0; offset < bytes.length; offset += 20) {
    if (!bluetoothPrinterConnected()) throw Error("Koneksi Bluetooth printer terputus.");
    onWrite();
    const chunk = bytes.slice(offset, offset + 20);
    if (target.properties.write) await target.writeValueWithResponse(chunk);
    else await target.writeValueWithoutResponse(chunk);
    await new Promise(resolve => setTimeout(resolve, 12));
  }
}
