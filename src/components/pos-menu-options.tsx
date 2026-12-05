"use client";

import { useEffect, useRef, useState } from "react";
import { UiIcon } from "@/components/ui-icon";
import { productPrice, type PaymentMethod, type PosProduct } from "@/lib/pos-preview";
import { coatingOptions, flavorOptions, sauceOptions, extraOptions, defaultCustomization, includedCoating, includedFlavor, customizedPrice, type PosCustomization } from "@/lib/pos-customization";
import { rupiah } from "@/lib/money";
import "./pos-menu-options.css";

export function PosMenuOptions({ product, catalog, method, quantity: initialQuantity, initialOptions, onConfirm, onClose }: {
  product: PosProduct; catalog: readonly PosProduct[]; method: PaymentMethod; quantity: number;
  initialOptions?: PosCustomization; onConfirm: (quantity: number, options: PosCustomization) => string | undefined; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState(() => initialOptions || defaultCustomization(product.name));
  const [quantity, setQuantity] = useState(String(initialQuantity));
  const [error, setError] = useState("");
  const fixedCoating = includedCoating(product.name) !== "original";
  const fixedSweet = !!includedFlavor(product.name);
  const unitPrice = customizedPrice({ name: product.name, price: productPrice(product, method) }, options, catalog.map(p => ({ name: p.name, price: productPrice(p, method) })));
  useEffect(() => {
    const active = document.activeElement as HTMLElement | null, element = dialog.current!;
    const overflow = document.body.style.overflow;
    element.showModal(); document.body.style.overflow = "hidden";
    return () => { element.close(); document.body.style.overflow = overflow; active?.focus(); };
  }, []);
  const select = (value: Partial<PosCustomization>) => { setOptions(previous => ({ ...previous, ...value })); setError(""); };
  return <dialog ref={dialog} className="pos-options-dialog" aria-labelledby="pos-options-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <form onSubmit={event => {
      event.preventDefault();
      const amount = Number(quantity);
      if (!Number.isInteger(amount) || amount < 1 || amount > 100) { setError("Jumlah harus 1–100 pcs."); return; }
      const message = onConfirm(amount, options);
      if (message) setError(message); else onClose();
    }}>
      <header className="pos-options-header"><span className="pos-options-product-icon"><UiIcon name="box" size={24} /></span><div><p>SESUAIKAN PESANAN</p><h2 id="pos-options-title">{product.name}</h2><span>Atur pilihan untuk setiap pcs menu ini.</span></div><button type="button" className="pos-options-close" aria-label="Tutup pilihan menu" onClick={onClose}>×</button></header>
      <div className="pos-options-body">
        <fieldset><legend><span className="pos-options-step">1</span>Balutan <small>{fixedCoating ? "Sudah termasuk" : "Pilih satu"}</small></legend>
          {fixedCoating ? <div className="pos-options-included"><span><UiIcon name="check" size={18} />{coatingOptions.find(c => c.key === options.coating)!.label}</span><small>Mengikuti menu yang dipilih</small></div> : <div className="pos-options-grid">{coatingOptions.map(coating => <label className="pos-option-tile" key={coating.key}><input type="radio" name="coating" value={coating.key} checked={options.coating === coating.key} onChange={() => select({ coating: coating.key })} /><span><strong>{coating.label}</strong><small>{coating.price ? "+ " + rupiah(coating.price) : "Tanpa tambahan"}</small></span></label>)}</div>}
        </fieldset>
        <fieldset><legend><span className="pos-options-step">2</span>Topping <small>{fixedSweet ? "Manis sudah termasuk harga menu" : "Opsional · + Rp 2.000 / pcs"}</small></legend>
          <div className="pos-options-grid">{([{ key: "none", label: "Tanpa topping" }, { key: "sweet", label: "Manis" }, { key: "katsuobushi", label: "Katsuobushi" }] as const).filter(t => !fixedSweet || t.key === "sweet").map(topping => <label className="pos-option-tile" key={topping.key}><input type="radio" name="topping" checked={options.topping === topping.key} onChange={() => select({ topping: topping.key, flavor: topping.key === "sweet" ? options.flavor || "Coklat" : undefined })} /><span><strong>{topping.label}</strong></span></label>)}</div>
          {options.topping === "sweet" && <div className="pos-options-flavors"><p>Pilih rasa manis</p><div className="pos-options-grid">{flavorOptions.map(flavor => <label className="pos-option-tile" key={flavor}><input type="radio" name="flavor" checked={options.flavor === flavor} onChange={() => select({ flavor })} /><span><strong>{flavor}</strong></span></label>)}</div></div>}
        </fieldset>
        <fieldset><legend><span className="pos-options-step">3</span>Saus <small>Gratis · {options.sauces.length}/3 dipilih</small></legend>
          <p className="pos-options-help">Boleh tanpa saus atau pilih hingga 3.</p><div className="pos-options-grid">{sauceOptions.map(sauce => <label className="pos-option-tile" key={sauce}><input type="checkbox" checked={options.sauces.includes(sauce)} disabled={!options.sauces.includes(sauce) && options.sauces.length >= 3} onChange={() => select({ sauces: options.sauces.includes(sauce) ? options.sauces.filter(item => item !== sauce) : [...options.sauces, sauce] })} /><span><strong>{sauce}</strong></span></label>)}</div>
        </fieldset>
        <fieldset><legend><span className="pos-options-step">+</span>Tambahan <small>Gratis · Boleh pilih keduanya</small></legend><div className="pos-options-grid">{extraOptions.map(extra => <label className="pos-option-tile" key={extra}><input type="checkbox" checked={options.extras.includes(extra)} onChange={() => select({ extras: options.extras.includes(extra) ? options.extras.filter(item => item !== extra) : [...options.extras, extra] })} /><span><strong>{extra}</strong></span></label>)}</div></fieldset>
        {error && <p className="pos-options-error" role="alert">{error}</p>}
      </div>
      <footer className="pos-options-footer"><div className="pos-options-quantity"><span>Jumlah</span><div><button type="button" aria-label="Kurangi jumlah pilihan" disabled={Number(quantity) <= 1} onClick={() => setQuantity(String(Math.max(1, Number(quantity || 1) - 1)))}>−</button><input type="number" aria-label="Jumlah pilihan menu" min="1" max="100" step="1" required value={quantity} onChange={event => setQuantity(event.target.value)} /><button type="button" aria-label="Tambah jumlah pilihan" disabled={Number(quantity) >= 100} onClick={() => setQuantity(String(Math.min(100, Number(quantity || 0) + 1)))}>+</button></div></div><div className="pos-options-total"><small>{rupiah(unitPrice)} / pcs</small><strong>{rupiah(unitPrice * (Number(quantity) || 0))}</strong></div><button className="button-primary pos-options-submit" type="submit"><UiIcon name="cart" size={17} />{initialOptions ? "Simpan pilihan" : "Masukkan keranjang"}</button></footer>
    </form>
  </dialog>;
}
