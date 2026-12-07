import { coatingOptions, defaultCustomization, flavorOptions, readStoredCustomization } from "@/lib/pos-customization";

export function posProductTotals(lines: readonly { productName: string; quantity: number; customization: unknown }[]) {
  const families = [
    { key: "moza", label: "Total Moza Terjual", quantity: 0 },
    { key: "mix", label: "Total Mix Terjual", quantity: 0 },
    { key: "sosis", label: "Total Sosis Terjual", quantity: 0 },
    { key: "beng", label: "Total Beng-Beng Terjual", quantity: 0 },
    { key: "other", label: "Produk Lainnya", quantity: 0 },
  ];
  const coatings = [...coatingOptions.map(c => ({ key: c.key as string, label: c.label, quantity: 0 })), { key: "unknown", label: "Belum tercatat", quantity: 0 }];
  const toppings = [{ key: "none", label: "Tanpa topping", quantity: 0 }, { key: "sweet", label: "Manis", quantity: 0 }, { key: "katsuobushi", label: "Katsuobushi", quantity: 0 }, { key: "unknown", label: "Belum tercatat", quantity: 0 }];
  const flavors = flavorOptions.map(label => ({ label, quantity: 0 }));
  let total = 0;
  for (const line of lines) {
    const quantity = line.quantity;
    const family = /moza|mozza/i.test(line.productName) ? "moza" : /beng.?beng/i.test(line.productName) ? "beng" : /\bmix\b/i.test(line.productName) ? "mix" : /sosis/i.test(line.productName) ? "sosis" : "other";
    families.find(f => f.key === family)!.quantity += quantity;
    total += quantity;
    // Older orders have no customization JSON; recover included coating/flavor from the saved menu name.
    // Invalid stored options stay unclassified instead of being counted as Original / no topping.
    const options = line.customization == null && family !== "other" ? defaultCustomization(line.productName) : readStoredCustomization(line.customization);
    coatings.find(c => c.key === (options?.coating || "unknown"))!.quantity += quantity;
    toppings.find(t => t.key === (options?.topping || "unknown"))!.quantity += quantity;
    if (options?.topping === "sweet") flavors.find(f => f.label === options.flavor)!.quantity += quantity;
  }
  return { total, families: families.filter(f => f.key !== "other" || f.quantity > 0), coatings: coatings.filter(c => c.key !== "unknown" || c.quantity > 0), toppings: toppings.filter(t => t.key !== "unknown" || t.quantity > 0), flavors };
}
