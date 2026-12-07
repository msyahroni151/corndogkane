"use client";

// Capture the same styled ReceiptPaper DOM used by the on-screen preview.
// Width is fixed to the print head; height grows with content, never fit-to-page.
export async function receiptCanvas(article: HTMLElement, paperWidth: 58 | 80) {
  if (document.fonts) await document.fonts.ready;
  await Promise.all([...article.querySelectorAll("img")].map(async image => {
    image.loading = "eager";
    await image.decode();
  }));
  const holder = document.createElement("div");
  holder.style.cssText = "position:fixed;left:-100000px;top:0;pointer-events:none;width:" + (paperWidth - 8) + "mm";
  const source = article.cloneNode(true) as HTMLElement;
  source.style.width = (paperWidth - 8) + "mm";
  source.style.maxWidth = "none";
  source.style.margin = "0";
  source.style.display = "flow-root";
  holder.append(source); document.body.append(holder);
  try {
    await Promise.all([...source.querySelectorAll("img")].map(async image => {
      image.loading = "eager";
      await image.decode();
    }));
    const rect = source.getBoundingClientRect();
    if (!rect.width || !rect.height) throw Error("Pratinjau struk belum siap.");
    const clone = source.cloneNode(true) as HTMLElement;
    const originals = [source, ...source.querySelectorAll<HTMLElement>("*")];
    const copies = [clone, ...clone.querySelectorAll<HTMLElement>("*")];
    for (let i = 0; i < originals.length; i++) {
      const styles = getComputedStyle(originals[i]);
      for (const property of styles) copies[i].style.setProperty(property, styles.getPropertyValue(property));
      copies[i].removeAttribute("id");
    }
    const images = [...clone.querySelectorAll("img")];
    await Promise.all(images.map(async (image, i) => {
      const original = source.querySelectorAll("img")[i];
      const response = await fetch(original.currentSrc || original.src, { credentials: "same-origin", mode: "cors" });
      if (!response.ok) throw Error("Logo struk tidak dapat dimuat.");
      const blob = await response.blob();
      image.src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob);
      });
      image.removeAttribute("srcset"); image.removeAttribute("sizes"); image.removeAttribute("loading");
    }));
    const width = paperWidth === 58 ? 384 : 576;
    const height = Math.ceil((rect.height + 2) * width / rect.width);
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw Error("Browser belum dapat menyiapkan gambar struk.");
    const markup = new XMLSerializer().serializeToString(clone);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${rect.width} ${rect.height + 2}"><foreignObject x="0" y="0" width="100%" height="100%">${markup}</foreignObject></svg>`;
    const image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await image.decode();
    context.fillStyle = "white"; context.fillRect(0, 0, width, height); context.drawImage(image, 0, 0);
    // Reading now catches any origin/canvas issue before any bytes reach the printer.
    context.getImageData(0, 0, width, height);
    return canvas;
  } finally { holder.remove(); }
}

export function rasterReceiptBytes(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) throw Error("Gambar struk belum siap.");
  const { width, height } = canvas;
  if (![384, 576].includes(width) || !height) throw Error("Ukuran gambar struk tidak valid.");
  const rowBytes = width / 8;
  const pixels = context.getImageData(0, 0, width, height).data;
  const parts: Uint8Array[] = [new Uint8Array([27, 64, 28, 46, 27, 97, 0, 29, 80, 203, 203])];
  for (let start = 0; start < height; start += 128) {
    const rows = Math.min(128, height - start), block = new Uint8Array(8 + rows * rowBytes);
    block.set([29, 118, 48, 0, rowBytes, 0, rows, 0]);
    for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) {
      const i = ((start + y) * width + x) * 4;
      const alpha = pixels[i + 3] / 255;
      const shade = (pixels[i] * .299 + pixels[i + 1] * .587 + pixels[i + 2] * .114) * alpha + 255 * (1 - alpha);
      if (shade < 180) block[8 + y * rowBytes + Math.floor(x / 8)] |= 128 >> (x % 8);
    }
    parts.push(block);
  }
  parts.push(new Uint8Array([27, 97, 0, 27, 74, 120]));
  const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0; for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}
