"use client";
import "./pos-payment-dialog.css";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UiIcon } from "@/components/ui-icon";
import { notifySuccess } from "@/components/notification-toasts";
import type { SaleInput } from "@/lib/sale-input";
import {
  type PosProduct,
  paymentMethods,
  productPrice,
  readPreviewDrafts,
  writePreviewDrafts,
  cartTotal,
  type CartItem,
  type PaymentMethod,
} from "@/lib/pos-preview";
import { PrintableReceipt } from "@/components/receipt-paper";
import { ReceiptPrinterControl } from "@/components/receipt-printer-control";
import {
  resolveReceiptSettings,
  type ReceiptKind,
  type ReceiptTemplateRecord,
} from "@/lib/receipt-templates";
import { APP_TIME_ZONE } from "@/lib/local-date";
import { rupiah } from "@/lib/money";
import { selectPosOutlet } from "@/app/(workspace)/pos/actions";
import { PosMenuOptions } from "@/components/pos-menu-options";
import { customizedPrice, customizationKey, customizationLabels, parseCustomization, type PosCustomization } from "@/lib/pos-customization";
export type PosOutlet = { id: string; name: string; areaName: string; reference?: boolean };
type Receipt = {
  dateISO: string;
  qrisImageUrl?: string;
  outletAddress?: string | null;
  outletId: string;
  kind: ReceiptKind;
  preview: boolean;
  id: string;
  date: string;
  outlet: string;
  cashier: string;
  method: string;
  received: number;
  total: number;
  print: boolean;
  items: { name: string; quantity: number; price: number; addons?: { name: string }[] }[];
};
function clockLabel(date: Date) {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZone: APP_TIME_ZONE,
  })
    .format(date)
    .replace(/\./g, ":");
}
export function PosCashier({
  userId,
  userName,
  outlets,
  draftId,
  canUseDrafts,
  receiptTemplates = [],
  catalog,
  crews,
  today,
  employeeId,
  initialOutletId,
  allowLocalTest = false,
}: {
  allowLocalTest?: boolean;
  catalog: PosProduct[];
  crews: { id: string; name: string; outletIds: string[] }[];
  today: string;
  employeeId?: string;
  initialOutletId?: string;
  userId: string;
  userName: string;
  outlets: PosOutlet[];
  draftId?: string;
  canUseDrafts: boolean;
  receiptTemplates?: ReceiptTemplateRecord[];
}) {
  const router = useRouter();
  function scheduledCrew(outletId: string) {
    const assigned = crews.filter((crew) => crew.outletIds.includes(outletId));
    return (
      assigned.find((crew) => crew.id === employeeId)?.id ||
      (assigned.length === 1 ? assigned[0].id : "")
    );
  }
  const [crewId, setCrewId] = useState(() => scheduledCrew(initialOutletId || outlets[0]?.id || ""));
  const [pending, setPending] = useState(false),
    [recoveryError, setRecoveryError] = useState(false);
  const attempt = useRef<SaleInput | null>(null),
    posting = useRef(false),
    pendingKey = "ck:pos-checkout:" + userId;


  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("Semua");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [menuOptions, setMenuOptions] = useState<{ productId: string; quantity: number; customization?: PosCustomization; editKey?: string } | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  // Reset menu quantities on entry and after development refreshes.
  useEffect(() => { setQuantities({}); }, []);
  const [method, setMethod] = useState<PaymentMethod>("TUNAI");
  const [outletId, setOutletId] = useState(initialOutletId || outlets[0]?.id || "");
  const [now, setNow] = useState<Date | null>(null);
  const [error, setError] = useState("");
  const [cash, setCash] = useState("");
  const [open, setOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [savedId, setSavedId] = useState<string | undefined>(draftId);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const outlet = outlets.find((item) => item.id === outletId);
  useEffect(() => {
    let disposed = false;
    async function recover() {
      try {
        const text = localStorage.getItem(pendingKey);
        if (!text) return;
        setRecoveryError(true);
        const body = JSON.parse(text) as SaleInput;
        if (!body.key || !Array.isArray(body.items)) throw Error("Data tertunda tidak valid.");
        const response = await fetch("/api/pos/sales?key=" + encodeURIComponent(body.key), {
          cache: "no-store",
        });
        if (disposed) return;
        if (response.ok) {
          const result = await response.json();
          attempt.current = null;
          setRetrying(false);
          try {
            localStorage.removeItem(pendingKey);
          } catch {}
          const saved = result.receipt;
          setReceipt({
            ...saved,
            kind: "CUSTOMER",
            print: false,
            date:
              new Intl.DateTimeFormat("id-ID", {
                timeZone: APP_TIME_ZONE,
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(saved.dateISO)) + " WIB",
          });
          setRecoveryError(false);
          notifySuccess(
            "Pembayaran sebelumnya sudah tersimpan. Riwayat dipulihkan tanpa membuat transaksi baru.",
          );
          router.refresh();
          return;
        }
        if (response.status !== 404)
          throw Error(
            "Status pembayaran belum dapat diperiksa. Jangan membuat transaksi yang sama lagi.",
          );
        if (!body.items.every((i) => catalog.some((p) => p.id === i.productId))) {
          attempt.current = null;
          setRetrying(false);
          try {
            localStorage.removeItem(pendingKey);
          } catch {}
          setRecoveryError(false);
          setError(
            "Pembayaran tertunda belum tercatat dan menu sudah berubah. Periksa kembali pesanan sebelum membayar.",
          );
          return;
        }
        attempt.current = body;
        setRetrying(true);
        setCart(body.items);
        setOutletId(body.outletId);
        setCrewId(body.crewId);
        setMethod(body.method);
        setCash(String(body.received));
        setOpen(true);
        setRecoveryError(false);
        setError(
          "Ada pembayaran yang belum tercatat. Coba ulang; kunci transaksi yang sama mencegah pencatatan ganda.",
        );
      } catch (reason) {
        if (!disposed) {
          setRecoveryError(true);
          setError(
            reason instanceof Error
              ? reason.message
              : "Periksa pembayaran tertunda sebelum membuat transaksi baru.",
          );
        }
      }
    }
    void recover();
    return () => {
      disposed = true;
    };
  }, [pendingKey]);
  useEffect(() => {
    if (!outletId) return;
    selectPosOutlet(outletId).catch(() => setError("Pilihan outlet belum tersimpan. Pilih ulang outlet sebelum membuka Riwayat Pesanan."));
  }, [outletId]);
  useEffect(() => {
    const tick = () => setNow(new Date());
    queueMicrotask(tick);
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!draftId) return;
    const draft = readPreviewDrafts(userId, catalog).find((item) => item.id === draftId);
    queueMicrotask(() => {
      if (draft) {
        setCart(draft.items);
        setSavedId(draft.id);
        if (draft.method) setMethod(draft.method);
        if (draft.outletId && outlets.some((item) => item.id === draft.outletId))
          setOutletId(draft.outletId);
      } else {
        setSavedId(undefined);
        setError("Draft tidak ditemukan di browser ini.");
      }
    });
  }, [draftId, userId, outlets]);
  useEffect(() => {
    if (!open || !dialog.current) return;
    const element = dialog.current;
    element.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = previous;
    };
  }, [open]);
  const products = catalog.filter(
    (product) =>
      (category === "Semua" || product.category === category) &&
      product.name.toLocaleLowerCase("id-ID").includes(query.trim().toLocaleLowerCase("id-ID")),
  );
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const total = cartTotal(cart, method, catalog);
  const received = Number(cash || 0);
  const validCash = Number.isSafeInteger(received) && received >= total && received <= 1000000000;
  const canCheckout =
    !pending &&
    !recoveryError &&
    total > 0 &&
    cart.length > 0 &&
    !!outlet &&
    (!!crewId || allowLocalTest);
  const canPay = canCheckout && (method !== "TUNAI" || validCash);
  function adjustQuantity(productId: string, delta: number) {
    setQuantities(previous => {
      const parsed = Number(previous[productId] || "0");
      const current = Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
      return { ...previous, [productId]: String(Math.max(0, Math.min(100, current + delta))) };
    });
  }
  function add(productId: string) {
    const quantity = Number(quantities[productId] || "0");
    const existing = cart.filter(item => item.productId === productId).reduce((n, item) => n + item.quantity, 0);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity + existing > 100) {
      setError("Jumlah harus 1–100 per menu, termasuk yang ada di keranjang.");
      return;
    }
    setError("");
    setMenuOptions({ productId, quantity });
  }
  function confirmOptions(quantity: number, raw: PosCustomization): string | undefined {
    if (!menuOptions) return "Buka kembali pilihan menu.";
    const customization = parseCustomization(raw), item = { productId: menuOptions.productId, quantity, customization }, key = customizationKey(item);
    const remaining = cart.filter(row => customizationKey(row) !== menuOptions.editKey);
    const existingTotal = remaining.filter(row => row.productId === item.productId).reduce((n, row) => n + row.quantity, 0);
    if (existingTotal + quantity > 100) return "Maksimal 100 pcs per menu, termasuk semua pilihan di keranjang.";
    const existing = remaining.find(row => customizationKey(row) === key);
    if (!existing && remaining.length >= 50) return "Maksimal 50 pilihan menu di satu transaksi.";
    setCart(existing ? remaining.map(row => customizationKey(row) === key ? { ...row, quantity: row.quantity + quantity } : row) : menuOptions.editKey ? cart.map(row => customizationKey(row) === menuOptions.editKey ? item : row) : [...remaining, item]);
    if (!menuOptions.editKey) setQuantities(previous => ({ ...previous, [item.productId]: "0" }));
    setError("");
  }
  function change(key: string, delta: number) {
    const current = cart.find(item => customizationKey(item) === key);
    if (delta > 0 && current && cart.filter(item => item.productId === current.productId).reduce((n, item) => n + item.quantity, 0) >= 100) return;
    setCart((previous) =>
      previous
        .map((item) =>
          customizationKey(item) === key
            ? { ...item, quantity: Math.min(100, item.quantity + delta) }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
    setError("");
  }
  function saveDraft() {
    if (!cart.length || !outlet || !canUseDrafts) return;
    try {
      const drafts = readPreviewDrafts(userId, catalog);
      if (!savedId && drafts.length >= 50) {
        setError("Maksimal 50 draft pratinjau. Hapus draft lama terlebih dahulu.");
        return;
      }
      const id = savedId || "DRAFT-" + crypto.randomUUID().toUpperCase();
      const old = drafts.find((item) => item.id === id);
      writePreviewDrafts(userId, [
        {
          id,
          createdAt: old?.createdAt || new Date().toISOString(),
          items: cart,
          outletId,
          method,
        },
        ...drafts.filter((item) => item.id !== id),
      ]);
      setSavedId(id);
      setError("");
      notifySuccess(
        "Draft pesanan tersimpan pada browser ini. Buka Riwayat Pesanan, tab Draft, untuk melanjutkan.",
      );
    } catch {
      setError("Draft belum tersimpan. Penyimpanan browser tidak tersedia.");
    }
  }
  function close() {
    if (posting.current || attempt.current) {
      setError("Konfirmasikan ulang pembayaran yang tertunda sebelum menutup popup.");
      return;
    }
    setOpen(false);
    trigger.current?.focus();
  }
  async function finish(shouldPrint: boolean) {
    if (posting.current || !outlet || (!attempt.current && !canPay)) return;
    posting.current = true;
    setPending(true);
    setError("");
    try {
      if (allowLocalTest && !crewId && !attempt.current) {
        const timestamp = new Date();
        const id = "TEST-" + crypto.randomUUID();
        setReceipt({ id, outletId: outlet.id, outlet: outlet.name, cashier: userName,
          dateISO: timestamp.toISOString(), date: new Intl.DateTimeFormat("id-ID", { timeZone: APP_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(timestamp) + " WIB",
          kind: "CUSTOMER", preview: true, print: shouldPrint, method, total, received: method === "TUNAI" ? received : total,
          items: cart.map(item => { const product = catalog.find(row => row.id === item.productId)!; return {
            name: product.name, quantity: item.quantity,
            price: customizedPrice({ name: product.name, price: productPrice(product, method) }, item.customization, catalog.map(row => ({ name: row.name, price: productPrice(row, method) }))),
            addons: customizationLabels(item.customization).map(name => ({ name })),
          }; }),
        });
        setOpen(false); setCart([]); setCash(""); setQuantities({});
        notifySuccess("Simulasi pembayaran selesai. Transaksi uji tidak dicatat ke omzet atau payroll.");
        return;
      }
      const body = attempt.current || {
        key:
          savedId && /^[A-F0-9-]{36}$/.test(savedId.slice(6))
            ? savedId.slice(6).toLowerCase()
            : crypto.randomUUID(),
        outletId: outlet.id,
        crewId,
        date: today,
        source: "POS" as const,
        method,
        received: method === "TUNAI" ? received : total,
        quotedTotal: total,
        notes: "",
        items: cart,
      };
      if (!attempt.current) {
        try {
          localStorage.setItem(pendingKey, JSON.stringify(body));
        } catch {
          throw Error(
            "Penyimpanan browser tidak tersedia. Transaksi belum dikirim; aktifkan penyimpanan browser terlebih dahulu.",
          );
        }
      }
      attempt.current = body;
      setRetrying(true);
      const response = await fetch("/api/pos/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 400) {
          attempt.current = null;
          setRetrying(false);
          try {
            localStorage.removeItem(pendingKey);
          } catch {}
        }
        throw Error(
          result.error || "Pembayaran belum dikonfirmasi. Coba ulang transaksi yang sama.",
        );
      }
      const saved = result.receipt,
        timestamp = new Date(saved.dateISO);
      attempt.current = null;
      setRetrying(false);
      try {
        localStorage.removeItem(pendingKey);
      } catch {}
      if (savedId) {
        try {
          writePreviewDrafts(
            userId,
            readPreviewDrafts(userId, catalog).filter((d) => d.id !== savedId),
          );
        } catch {
          /* Receipt already persisted; do not retry it as a new sale. */
        }
      }
      setReceipt({
        ...saved,
        kind: "CUSTOMER",
        print: shouldPrint,
        date:
          new Intl.DateTimeFormat("id-ID", {
            timeZone: APP_TIME_ZONE,
            dateStyle: "medium",
            timeStyle: "short",
          }).format(timestamp) + " WIB",
      });
      try {
        localStorage.setItem("ck:sales-updated", saved.id);
      } catch {}
      setOpen(false);
      setCart([]);
      setCash("");
      setSavedId(undefined);
      notifySuccess(
        saved.stockPending
          ? "Transaksi tersimpan. Ada pemakaian bahan yang belum diproses; periksa Monitoring Outlet."
          : "Transaksi tersimpan dan Monitoring Outlet diperbarui.",
      );
      if (draftId) router.replace("/pos");
      else router.refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Koneksi terputus. Coba ulang pembayaran yang sama.",
      );
    } finally {
      posting.current = false;
      setPending(false);
    }
  }
  return (
    <div className="pos-viewport">
      {!outlets.length && (
        <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm">
          Belum ada outlet aktif sesuai jadwal Anda. Hubungi admin untuk memeriksa jadwal HR.
        </p>
      )}
      <section aria-label="Informasi kasir" className="kane-outlet-bar panel">
        <div>
          <h2>CORNDOG KANE</h2>
          <p className="kane-kicker">PENCATATAN PENJUALAN</p>
          <p className="mt-1 text-xs text-slate-500">
            {outlet?.name || "Pilih outlet"}
            {outlet?.areaName ? ` · ${outlet.areaName}` : ""}
          </p>
        </div>
        <div className="kane-outlet-controls">
          <ReceiptPrinterControl />
          <span className="text-xs text-slate-500">{userName}</span>
          <label>
            <span className="sr-only">Outlet kasir</span>
            <select
              aria-label="Outlet kasir"
              value={outletId}
              onChange={(event) => {
                setOutletId(event.target.value);
                setCrewId(scheduledCrew(event.target.value));
              }}
            >
              {outlets.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <div className="kane-clock">
            <strong>{now ? clockLabel(now) : "--:--:--"} WIB</strong>
            <small>
              {now
                ? new Intl.DateTimeFormat("id-ID", {
                    weekday: "short",
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    timeZone: APP_TIME_ZONE,
                  }).format(now)
                : ""}
            </small>
          </div>
        </div>
      </section>
      <p className="pos-ready-note text-xs text-slate-500">
        Siap. Outlet {outlet?.name || "belum dipilih"} · {userName}
        {outlet?.reference ? " · Outlet referensi" : ""}
      </p>
      <div className="pos-layout kane-pos-layout">
        <section aria-label="Daftar menu" className="pos-catalog-column min-w-0">
          <div className="pos-filter panel">
            <label className="pos-search">
              <UiIcon name="search" size={16} />
              <input
                aria-label="Cari menu"
                placeholder="Cari menu…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query && (
                <button type="button" aria-label="Hapus pencarian" onClick={() => setQuery("")}>
                  ×
                </button>
              )}
            </label>
            <div className="pos-categories" aria-label="Kategori menu">
              {["Semua", ...new Set(catalog.map((p) => p.category))].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={category === value}
                  className={category === value ? "selected" : ""}
                  onClick={() => setCategory(value)}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>
          <div className="panel pos-products kane-products">
            <div className="pos-section-heading">
              <h2>
                <UiIcon name="box" size={16} />
                Menu
              </h2>
              <span>{products.length} menu</span>
            </div>
            <div className="pos-product-grid">
              {products.map((product) => (
                <article className="pos-product" key={product.id}>
                  <div className="flex items-center gap-2">
                    <span className="pos-product-icon" aria-hidden="true">
                      ♨
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold">{product.name}</h3>
                      <p className="mt-1 text-[11px] text-slate-500">Per pcs</p>
                    </div>
                  </div>
                  <p className="mt-2 text-sm font-bold text-emerald-700">
                    {rupiah(productPrice(product, method))}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <div className="pos-quantity-stepper" role="group" aria-label={`Atur jumlah ${product.name}`}>
                    <button type="button" className="pos-quantity-step" aria-label={`Kurangi jumlah ${product.name}`} disabled={Number(quantities[product.id] || "0") <= 0} onClick={() => adjustQuantity(product.id, -1)}>−</button>
                    <input
                      aria-label={`Jumlah ${product.name}`}
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      placeholder="Qty"
                      value={quantities[product.id] ?? "0"}
                      onChange={(event) =>
                        setQuantities((previous) => ({
                          ...previous,
                          [product.id]: event.target.value,
                        }))
                      }
                      className="pos-quantity-input"
                    />
                    <button type="button" className="pos-quantity-step" aria-label={`Tambah jumlah ${product.name}`} disabled={Number(quantities[product.id] || "0") >= 100} onClick={() => adjustQuantity(product.id, 1)}>+</button>
                    </div>
                    <button
                      type="button"
                      aria-label={`Tambahkan ${product.name}`}
                      className="pos-add"
                      onClick={() => add(product.id)}
                    >
                      + Tambah
                    </button>
                  </div>
                </article>
              ))}
            </div>
            {!products.length && (
              <div className="pos-no-menu">
                <UiIcon name="search" size={28} />
                <h3>Menu tidak ditemukan</h3>
                <p>Coba kata kunci atau kategori lainnya.</p>
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => {
                    setQuery("");
                    setCategory("Semua");
                  }}
                >
                  Tampilkan semua menu
                </button>
              </div>
            )}
          </div>
        </section>
        <section aria-label="Keranjang" className="panel pos-cart kane-cart">
          <div className="pos-cart-header">
            <h2>
              <UiIcon name="cart" size={18} />
              Keranjang
            </h2>
            <span className="badge" aria-live="polite">
              {count} item
            </span>
          </div>
          <div className="pos-cart-items">
            {!cart.length ? (
              <div className="pos-empty-cart">
                <span>
                  <UiIcon name="cart" size={32} />
                </span>
                <h3>Keranjang masih kosong</h3>
                <p>Pilih menu untuk mulai transaksi.</p>
              </div>
            ) : (
              <>
                <div className="mb-2 flex justify-end">
                  <button
                    type="button"
                    className="text-xs text-slate-500 hover:text-red-600"
                    onClick={() => {
                      setCart([]);
                      setSavedId(undefined);
                      setCash("");
                    }}
                  >
                    Kosongkan keranjang
                  </button>
                </div>
                {cart.map((item) => {
                  const product = catalog.find((product) => product.id === item.productId)!;
                  const price = customizedPrice({ name: product.name, price: productPrice(product, method) }, item.customization, catalog.map(p => ({ name: p.name, price: productPrice(p, method) })));
                  const key = customizationKey(item);
                  return (
                    <div className="pos-cart-row" key={key}>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{product.name}</p>
                        <p className="mt-1 text-xs text-slate-500">{rupiah(price)} / pcs</p>
                        {item.customization && <div className="pos-cart-options">{customizationLabels(item.customization).map(label => <p key={label}>{label}</p>)}</div>}
                        <button type="button" className="mt-1 text-[11px] font-semibold text-emerald-700" aria-label={`Ubah pilihan ${product.name}`} onClick={() => setMenuOptions({ ...item, editKey: key })}>Ubah pilihan</button>
                        <div className="pos-stepper">
                          <button
                            type="button"
                            aria-label={`Kurangi ${product.name}`}
                            onClick={() => change(key, -1)}
                          >
                            −
                          </button>
                          <span aria-label={`Jumlah di keranjang ${product.name}`}>
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Tambah ${product.name}`}
                            disabled={cart.filter(row => row.productId === item.productId).reduce((n, row) => n + row.quantity, 0) >= 100}
                            onClick={() => change(key, 1)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold">{rupiah(price * item.quantity)}</p>
                        <button
                          type="button"
                          aria-label={`Hapus ${product.name}`}
                          className="mt-3 text-xs text-slate-400 hover:text-red-600"
                          onClick={() =>
                            setCart((previous) =>
                              previous.filter((row) => customizationKey(row) !== key),
                            )
                          }
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
          <div className="pos-payment kane-payment pos-cart-checkout">
            <div className="pos-checkout-total"><span>Total pesanan <small>{count} item</small></span><strong aria-label="Total keranjang">{rupiah(total)}</strong></div>
            {error && !open && <p role="alert" className="mb-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">{error}</p>}
            <button type="button" disabled={!canCheckout} className="button-primary w-full" onClick={event => { trigger.current = event.currentTarget; setOpen(true); }}><UiIcon name="wallet" size={16} />Metode Pembayaran</button>
            {canUseDrafts && <button type="button" className="mt-3 w-full text-xs font-medium text-emerald-700 disabled:text-slate-400" disabled={!cart.length || !outlet || pending || retrying} onClick={saveDraft}>Simpan draft pesanan</button>}
          </div>
        </section>
      </div>
      {open && (
        <dialog
          ref={dialog}
          aria-labelledby="pos-payment-title"
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          className="pos-payment-dialog"
        >
          <header className="pos-checkout-header"><div><p className="pos-checkout-kicker">Selesaikan pesanan</p><h2 id="pos-payment-title">Metode Pembayaran</h2><p className="pos-checkout-caption">{outlet?.name} · {count} item</p></div><button type="button" disabled={pending || retrying} aria-label="Tutup pembayaran" className="button-secondary" onClick={close}>Tutup</button></header>
          <div className="pos-checkout-body">
            <div className="pos-checkout-amount"><span>Total pembayaran</span><strong>{rupiah(total)}</strong><p>Pilih metode pembayaran untuk melanjutkan.</p></div>
            <p className="mb-2 text-xs text-slate-500">Metode pembayaran</p>
            <div className="pos-methods" role="group" aria-label="Pilihan metode pembayaran">
              {paymentMethods.map((value) => (
                <button
                  key={value}
                  disabled={pending || retrying}
                  type="button"
                  aria-pressed={method === value}
                  className={method === value ? "selected" : ""}
                  onClick={() => {
                    setMethod(value);
                    setCash("");
                  }}
                >
                  {value}
                </button>
              ))}
            </div>
            <label className="field mt-3 !gap-1.5 !text-xs !font-medium">
              Uang diterima (Rp)
              <input
                aria-label="Uang diterima"
                inputMode="numeric"
                maxLength={17}
                disabled={method !== "TUNAI" || pending || retrying}
                value={
                  method !== "TUNAI"
                    ? total.toLocaleString("id-ID")
                    : cash
                      ? Number(cash).toLocaleString("id-ID")
                      : ""
                }
                placeholder="Rp. 0"
                onChange={(event) =>
                  setCash(event.target.value.replace(/[^0-9]/g, "").slice(0, 10))
                }
              />
            </label>
            <p className="mt-2 text-[11px] text-slate-500">
              {method === "TUNAI"
                ? "Masukkan nominal uang pelanggan."
                : "Nominal mengikuti total pembayaran non-tunai."}
            </p>

            <details className="pos-checkout-order"><summary>Rincian pesanan · {count} item</summary><div>{cart.map(item => { const product = catalog.find(p => p.id === item.productId)!; return <div key={customizationKey(item)}><span>{item.quantity} × {product.name}{item.customization && <small className="pos-cart-options block">{customizationLabels(item.customization).join(" · ")}</small>}</span><strong>{rupiah(customizedPrice({name: product.name, price: productPrice(product, method)},item.customization,catalog.map(p => ({name:p.name,price:productPrice(p,method)})))*item.quantity)}</strong></div>; })}</div></details>
            <dl className="pos-totals">
              <div>
                <dt>Subtotal</dt>
                <dd>{rupiah(total)}</dd>
              </div>
              <div className="pos-grand-total">
                <dt>Total</dt>
                <dd aria-label="Total pembayaran">{rupiah(total)}</dd>
              </div>
              {method === "TUNAI" && received > 0 && cart.length > 0 && (
                <div>
                  <dt>Kembalian</dt>
                  <dd aria-label="Kembalian">{rupiah(Math.max(0, received - total))}</dd>
                </div>
              )}
            </dl>
            {method === "TUNAI" && cart.length > 0 && received > 0 && !validCash && (
              <p className="mb-3 text-xs text-amber-700">
                Uang diterima belum mencukupi total pembayaran.
              </p>
            )}
            {error && (
              <p role="alert" className="mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                {error}
              </p>
            )}

            <p className="pos-checkout-caption">{allowLocalTest && !crewId ? "Mode uji lokal superadmin: simulasi pembayaran dan cetak contoh. Tidak dicatat ke omzet atau payroll." : `Periksa pembayaran sebelum menyimpan transaksi untuk ${userName}.`}</p>
          </div>
          <footer className="pos-checkout-footer"><button type="button" className="button-primary" disabled={pending || (!canPay && !retrying)} onClick={() => void finish(true)}>{pending ? "Menyimpan…" : "Simpan & Print Struk"}</button><button type="button" className="button-secondary" disabled={pending || (!canPay && !retrying)} onClick={() => void finish(false)}>{pending ? "Menyimpan…" : "Simpan Tanpa Struk"}</button></footer>
        </dialog>
      )}
      {receipt?.print && (
        <PrintableReceipt
          data={receipt}
          settings={resolveReceiptSettings(receiptTemplates, receipt.outletId, receipt.kind)}
          kind={receipt.kind}
          printKey={receipt.id}
        />
      )}
      {menuOptions && <PosMenuOptions product={catalog.find(product => product.id === menuOptions.productId)!} catalog={catalog} method={method} quantity={menuOptions.quantity} initialOptions={menuOptions.customization} onConfirm={confirmOptions} onClose={() => setMenuOptions(null)} />}
    </div>
  );
}
