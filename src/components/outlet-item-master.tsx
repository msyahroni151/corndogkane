"use client";
import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { manageOutletItem } from "@/app/outlet-item-actions";
import { FormDialog, useCloseFormDialog } from "@/components/form-dialog";
import { outletItemCategories } from "@/lib/outlet-item-categories";
import { SortableTable } from "@/components/sortable-table";
type WarehouseItem = {id: string; name: string; unit: string};
export type OutletMasterRow = {id: string; name: string; category: string; unit: string; active: boolean; version: string; warehouseItemId: string | null};
function ItemForm({item, warehouse, operation = "SAVE"}: {item?: OutletMasterRow; warehouse: WarehouseItem[]; operation?: string}) {
  const [state, action, pending] = useActionState(manageOutletItem, {}), close = useCloseFormDialog(), router = useRouter(), done = useRef(false);
  useEffect(() => { if (state.success && !pending && !done.current) { done.current = true; close?.(); router.refresh(); } }, [state, pending, close, router]);
  return <form action={action} className="space-y-5">
    <input type="hidden" name="id" value={item?.id || ""}/><input type="hidden" name="version" value={item?.version || ""}/><input type="hidden" name="operation" value={operation}/>
    <fieldset disabled={pending} className="min-w-0 space-y-4">
      {operation === "SAVE" ? <>
        <label className="field">Nama barang *<input name="name" required maxLength={160} defaultValue={item?.name} placeholder="Nama barang outlet"/></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field">Kategori *<select name="category" defaultValue={item?.category || "Bahan Mentah"}>{outletItemCategories.map(c => <option key={c}>{c}</option>)}</select></label>
          <label className="field">Satuan *<input name="baseUnit" required maxLength={24} defaultValue={item?.unit || "PCS"} list="outlet-master-units" placeholder="PCS, GRAM, ML, UNIT"/><datalist id="outlet-master-units">{["PCS", "GRAM", "ML", "UNIT", "SET"].map(u => <option key={u} value={u}/>)}</datalist></label>
        </div>
        <label className="field">Barang padanan di gudang (opsional)<select name="warehouseItemId" defaultValue={item?.warehouseItemId || ""}><option value="">Tidak dihubungkan ke gudang</option>{warehouse.map(w => <option key={w.id} value={w.id}>{w.name} · {w.unit.toLowerCase()}</option>)}</select></label>
        <p className="rounded-xl bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-800">Barang outlet berdiri sendiri. Hubungkan barang gudang hanya jika akan meminta kiriman atau melakukan retur. Satuannya harus sama. Jumlah stok diisi melalui Catat Stok / Pemakaian.</p>
      </> : <p className="text-sm">{operation === "ARCHIVE" ? "Nonaktifkan" : "Aktifkan kembali"} <strong>{item?.name}</strong>? Stok dan riwayat pencatatannya tetap tersimpan.</p>}
    </fieldset>
    {state.error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
    <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" className="button-secondary" disabled={pending} onClick={close}>Batal</button><button className="button-primary" disabled={pending}>{pending ? "Menyimpan..." : operation === "SAVE" ? "Simpan Barang" : operation === "ARCHIVE" ? "Nonaktifkan" : "Aktifkan"}</button></div>
  </form>;
}
export function OutletItemMaster({items, warehouse}: {items: OutletMasterRow[]; warehouse: WarehouseItem[]}) {
  return <section className="panel overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5"><div><h2 className="font-bold">Master Barang Outlet</h2><p className="mt-1 text-xs text-slate-500">Daftar bahan, perlengkapan, dan aset untuk outlet. Terpisah dari master gudang.</p></div><FormDialog title="Tambah Barang Outlet" trigger="+ Tambah Barang Outlet"><ItemForm warehouse={warehouse}/></FormDialog></div>
    <div className="overflow-x-auto"><SortableTable className="w-full min-w-[650px] text-left text-sm"><thead><tr>{["Nama barang", "Kategori", "Satuan", "Padanan gudang", "Status", "Aksi"].map(h => <th key={h} className="p-4">{h}</th>)}</tr></thead><tbody>{items.map(i => <tr key={i.id}><td className="p-4 font-semibold">{i.name}</td><td className="p-4">{i.category}</td><td className="p-4">{i.unit.toLowerCase()}</td><td className="p-4">{warehouse.find(w => w.id === i.warehouseItemId)?.name || "Mandiri"}</td><td className="p-4">{i.active ? "Aktif" : "Nonaktif"}</td><td className="p-4"><div className="flex flex-wrap gap-2"><FormDialog title="Edit Barang Outlet" trigger="Edit"><ItemForm item={i} warehouse={warehouse}/></FormDialog><FormDialog title={i.active ? "Nonaktifkan Barang" : "Aktifkan Barang"} trigger={i.active ? "Nonaktifkan" : "Aktifkan"}><ItemForm item={i} warehouse={warehouse} operation={i.active ? "ARCHIVE" : "RESTORE"}/></FormDialog></div></td></tr>)}{!items.length && <tr><td colSpan={6} className="p-10 text-center text-slate-500">Belum ada barang outlet. Klik + Tambah Barang Outlet untuk mulai mengisi.</td></tr>}</tbody></SortableTable></div>
  </section>;
}
