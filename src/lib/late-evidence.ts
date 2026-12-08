import "server-only";
import sharp from "sharp";
import { sealPrivate } from "@/lib/private-data";
import { PortalInputError } from "@/lib/portal-input-error";
export async function prepareLateEvidence(value: unknown) {
  if (value == null) return {};
  if (typeof value !== "object" || !("name" in value) || !("data" in value) || typeof value.name !== "string" || typeof value.data !== "string") throw new PortalInputError("Lampiran bukti telat tidak valid.");
  const match = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value.data);
  if (!match || match[2].length > 2796204) throw new PortalInputError("Gunakan JPG, PNG, WebP, atau PDF maksimal 2 MB.");
  let bytes = Buffer.from(match[2], "base64"), mime = match[1];
  if (!bytes.length || bytes.length > 2097152) throw new PortalInputError("Bukti telat maksimal 2 MB.");
  if (mime === "application/pdf") {
    if (bytes.subarray(0,5).toString() !== "%PDF-") throw new PortalInputError("File PDF tidak valid.");
  } else {
    try {
      const image = sharp(bytes, { limitInputPixels: 16000000 });
      const meta = await image.metadata();
      if (!["jpeg", "png", "webp"].includes(meta.format || "")) throw Error();
      bytes = await image.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
      mime = "image/jpeg";
    } catch { throw new PortalInputError("Gambar bukti telat tidak dapat dibaca."); }
  }
  const stem = value.name.replace(/[^a-zA-Z0-9 ._-]/g,"_").replace(/\.[^.]*$/, "").slice(0,130) || "bukti-telat";
  return { lateEvidence: sealPrivate(bytes, "late-evidence"), lateEvidenceName: stem + (mime === "application/pdf" ? ".pdf" : ".jpg"), lateEvidenceMime: mime };
}
