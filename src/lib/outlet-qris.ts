import sharp from "sharp";

export async function readOutletQris(form: FormData) {
  const action = String(form.get("qrisAction") || "KEEP");
  if (!["KEEP", "REPLACE", "REMOVE"].includes(action)) throw Error("Pilihan QRIS tidak valid.");
  if (action !== "REPLACE") return { action, image: null };
  const value = form.get("qrisImage");
  if (typeof value !== "string" || value.length > 700000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))
    throw Error("Unggah gambar QRIS yang valid. Gunakan gambar yang lebih sederhana jika terlalu besar.");
  try {
    const input = Buffer.from(value.slice(value.indexOf(",") + 1), "base64");
    const source = sharp(input, { limitInputPixels: 16000000 });
    const metadata = await source.metadata();
    if (metadata.format !== "png" || !metadata.width || !metadata.height || metadata.width < 100 || metadata.height < 100)
      throw Error("Ukuran gambar terlalu kecil.");
    const image = await source.rotate().flatten({ background: "white" }).resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).png().toBuffer();
    if (image.length > 500000) throw Error("Gambar terlalu besar.");
    return { action, image };
  } catch {
    throw Error("Gambar QRIS tidak dapat dibaca. Gunakan gambar PNG, JPG, atau WebP yang jelas.");
  }
}
