export const coatingOptions = [
  { key: "original", label: "Original", price: 0 },
  { key: "crumble", label: "Crumble", price: 1000 },
  { key: "mie", label: "Mie", price: 2000 },
  { key: "kentang", label: "Kentang", price: 3000 },
  { key: "cornflakes", label: "Cornflakes", price: 3000 },
] as const;
export const flavorOptions = ["Coklat", "Greentea", "Strawberry", "Taro", "Tiramisu", "Vanilla"] as const;
export const sauceOptions = ["Saos Cabai", "Saos Tomat", "Saos Mayonaise", "Saos Keju", "Saos Lava"] as const;
export const extraOptions = ["Nori", "Chili Powder"] as const;
export type PosCustomization = {
  coating: typeof coatingOptions[number]["key"];
  topping: "none" | "sweet" | "katsuobushi";
  flavor?: typeof flavorOptions[number];
  sauces: (typeof sauceOptions[number])[];
  extras: (typeof extraOptions[number])[];
};
export function includedCoating(name: string) {
  return coatingOptions.find(option => option.key !== "original" && new RegExp("\\b" + option.key + "\\b", "i").test(name))?.key || "original";
}
export function includedFlavor(name: string) {
  return flavorOptions.find(flavor => new RegExp("\\b" + flavor + "\\b", "i").test(name));
}
export function defaultCustomization(name: string): PosCustomization {
  const flavor = includedFlavor(name);
  return { coating: includedCoating(name), topping: flavor ? "sweet" : "none", ...(flavor ? { flavor } : {}), sauces: [], extras: [] };
}
export function parseCustomization(value: unknown): PosCustomization {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Pilihan menu tidak valid.");
  const v = value as Record<string, unknown>;
  if (!coatingOptions.some(option => option.key === v.coating) || !["none", "sweet", "katsuobushi"].includes(v.topping as string)) throw Error("Pilih balutan dan topping yang tersedia.");
  if (v.topping === "sweet" ? !flavorOptions.includes(v.flavor as PosCustomization["flavor"] & string) : v.flavor !== undefined) throw Error("Pilihan rasa manis tidak valid.");
  function selection(options: readonly string[], input: unknown, max: number) {
    if (!Array.isArray(input) || input.length > max || new Set(input).size !== input.length || input.some(item => !options.includes(item))) throw Error(max === 3 ? "Pilih maksimal 3 saus yang tersedia." : "Pilihan tambahan tidak valid.");
    return options.filter(option => input.includes(option));
  }
  return { coating: v.coating as PosCustomization["coating"], topping: v.topping as PosCustomization["topping"], ...(v.topping === "sweet" ? { flavor: v.flavor as PosCustomization["flavor"] } : {}), sauces: selection(sauceOptions, v.sauces, 3) as PosCustomization["sauces"], extras: selection(extraOptions, v.extras, 2) as PosCustomization["extras"] };
}
export function customizationKey(item: { productId: string; customization?: PosCustomization }) {
  return item.productId + (item.customization ? ":" + JSON.stringify(item.customization) : "");
}
export function customizationLabels(options?: PosCustomization) {
  if (!options) return [];
  return ["Balutan: " + coatingOptions.find(c => c.key === options.coating)!.label,
    "Topping: " + (options.topping === "sweet" ? "Manis · " + options.flavor : options.topping === "katsuobushi" ? "Katsuobushi" : "Tanpa topping"),
    "Saus: " + (options.sauces.join(", ") || "Tanpa saus"),
    ...(options.extras.length ? ["Tambahan: " + options.extras.join(", ")] : []),
  ];
}
type PricedProduct = { name: string; price: number };
export function customizedPrice(product: PricedProduct, options: PosCustomization | undefined, catalog: readonly PricedProduct[] = []) {
  if (!options) return product.price;
  const fixed = includedCoating(product.name);
  if (fixed !== "original" && options.coating !== fixed) throw Error("Balutan menu ini sudah termasuk dan tidak dapat diganti.");
  const flavor = includedFlavor(product.name);
  if (flavor && options.topping !== "sweet") throw Error("Menu rasa manis sudah termasuk topping Manis.");
  let price = product.price;
  if (fixed === "original" && options.coating !== "original") {
    const coating = coatingOptions.find(c => c.key === options.coating)!;
    const originalName = product.name.replace(/\b(?:Original|Coklat|Greentea|Strawberry|Taro|Tiramisu|Vanilla)\b/gi, "").trim();
    const variant = catalog.find(p => p.name.toLowerCase() === (originalName + " " + coating.label).toLowerCase());
    price = variant ? variant.price + (flavor ? 2000 : 0) : price + coating.price;
  }
  if (options.topping !== "none" && !flavor) price += 2000;
  if (!Number.isSafeInteger(price) || price <= 0) throw Error("Harga menu tidak valid.");
  return price;
}
export function readStoredCustomization(value: unknown): PosCustomization | undefined {
  if (value == null) return undefined;
  try { return parseCustomization(value); } catch { return undefined; }
}
