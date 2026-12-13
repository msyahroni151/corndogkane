import { normalizedQuantity } from "@/lib/goods-receipts";
import { normalizeInputUnit, normalizeStockUnit, validStockUnit } from "@/lib/stock-units";
export function purchasePackaging(packaging:string,quantity:string,input:string,baseUnit:string){
 const packagingUnit=packaging.trim().replace(/\s+/g," ").toUpperCase();
 if(packagingUnit.length>40)throw new Error("Kemasan pembelian maksimal 40 karakter.");
 if(!quantity.trim())return {packagingUnit:packagingUnit||baseUnit,purchaseQuantityPerPack:null,purchaseInputUnit:null};
 const purchaseInputUnit=normalizeInputUnit(input);
 if(!packagingUnit||!/^\d{1,7}(\.\d{1,3})?$/.test(quantity)||Number(quantity)<=0||Number(quantity)>1000000)
  throw new Error("Isi kemasan dan jumlah per kemasan yang valid, maksimal 1 juta dan 3 desimal.");
 if(!validStockUnit(purchaseInputUnit)||normalizeStockUnit(purchaseInputUnit)!==baseUnit)
  throw new Error("Satuan isi pembelian harus sesuai satuan acuan stok. Gunakan kg untuk gram atau liter untuk ml.");
 return {packagingUnit,purchaseQuantityPerPack:Number(quantity),purchaseInputUnit};
}
export function masterReceiptLine(master:{id:string;name:string;kind:string;active:boolean;packagingUnit:string;baseUnit:string;purchaseQuantityPerPack:unknown;purchaseInputUnit:string|null;updatedAt:Date},line:{itemId:string;itemVersion:string;packCount:number;pricePerPack:number;amount:number}){
 if(!master.active||!["RAW","SUB","FINISHED"].includes(master.kind))throw new Error("Pilih barang gudang aktif dari Stok & Inventori.");
 if(master.id!==line.itemId)throw new Error("Barang tidak sesuai master yang dipilih.");
 if(master.updatedAt.toISOString()!==line.itemVersion)throw new Error(`Data ${master.name} sudah berubah. Muat ulang form dan pilih ulang barang.`);
 if(!master.purchaseQuantityPerPack||!master.purchaseInputUnit)throw new Error(`Atur kemasan dan konversi ${master.name} di master Stok & Inventori terlebih dahulu.`);
 const settings=purchasePackaging(master.packagingUnit,String(master.purchaseQuantityPerPack),master.purchaseInputUnit,master.baseUnit);
 const quantityPerPack=Number(settings.purchaseQuantityPerPack),inputUnit=settings.purchaseInputUnit!;
 const normalized=normalizedQuantity(line.packCount,quantityPerPack,inputUnit);
 if(!Number.isFinite(normalized.quantity)||normalized.quantity<=0||normalized.quantity>1000000000)throw new Error("Total kuantitas barang terlalu besar atau terlalu kecil.");
 return {itemId:master.id,itemName:master.name,packCount:line.packCount,packagingUnit:settings.packagingUnit,quantityPerPack,inputUnit,quantity:normalized.quantity,baseUnit:master.baseUnit,amount:line.amount};
}
