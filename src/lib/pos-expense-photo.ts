import "server-only";
import sharp from "sharp";
import { sealPrivate } from "@/lib/private-data";
export class PosExpenseError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export async function prepareExpensePhoto(value: unknown) {
  if (typeof value !== "string" || value.length > 280000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value)) throw new PosExpenseError("Ambil foto bukti dalam format JPEG maksimal 200 KB.");
  const bytes = Buffer.from(value.slice(23), "base64");
  if (bytes.length < 1000 || bytes.length > 200000 || bytes[0] !== 255 || bytes[1] !== 216) throw new PosExpenseError("Foto bukti tidak valid. Ambil ulang foto.");
  try {
    const image = sharp(bytes, { limitInputPixels: 16000000 });
    const meta = await image.metadata();
    if (meta.format !== "jpeg" || !meta.width || !meta.height || meta.width < 320 || meta.height < 240) throw Error("invalid image");
    const jpeg = await image.rotate().resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    if (jpeg.length > 300000) throw Error("large image");
    return sealPrivate(jpeg, "pos-expense-photo");
  } catch { throw new PosExpenseError("Foto bukti tidak dapat dibaca. Ambil ulang dengan kamera."); }
}
