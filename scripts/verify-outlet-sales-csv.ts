import assert from "node:assert/strict";
import {
  csvHeaders,
  readCsv,
  encodeCsv,
  parseSalesCsv,
  salesCsvValues,
  salesCsvTemplate,
  salesExportHeaders,
  salesExportValues,
} from "../src/lib/outlet-sales-csv";
import {
  operationalProducts,
  canRecordOutletCrew,
  canImportOutletCrew,
} from "../src/lib/outlet-operations";
const raw: Record<string, string | number> = {
  tanggal: "2026-11-01",
  outlet: "OUTLET A",
  crew: "CREW A",
  mozarella: 10,
  sosis: 5,
  qris: 20000,
  pengeluaran: 5000,
  setoran_tunai: 105000,
  total_penjualan: 130000,
  keterangan_pengeluaran: 'Es batu, plastik "besar"\nbaris kedua',
  sumber_penjualan: "MANUAL",
};
const make = (extra: Record<string, string | number | undefined> = {}) =>
  encodeCsv([csvHeaders, salesCsvValues({ ...raw, ...extra })]);
let parsed = parseSalesCsv(make());
assert.deepEqual(parsed.errors, []);
assert.equal(parsed.rows[0].totalGross, 130000);
assert.equal(parsed.rows[0].expenseNotes, raw.keterangan_pengeluaran);
assert.equal(parsed.rows[0].cashReceived, 105000);
assert.equal(parsed.rows[0].doughUsed, null);
assert.deepEqual(
  readCsv(
    encodeCsv([
      ["=SUM(A1:A2)", "+1", "-1", "@name", "'ordinary", "text", '"quotes"', "line\nbreak"],
    ]),
  )[0],
  ["=SUM(A1:A2)", "+1", "-1", "@name", "'ordinary", "text", '"quotes"', "line\nbreak"],
);
const semicolon =
  csvHeaders.join(";") +
  "\r\n" +
  salesCsvValues({
    ...raw,
    keterangan_pengeluaran: "Cash",
    tanggal: "01/11/2026",
    harga_mozarella: "12.000",
    total_penjualan: 150000,
  }).join(";");
parsed = parseSalesCsv(semicolon);
assert.deepEqual(parsed.errors, []);
assert.equal(parsed.rows[0].date, "2026-11-01");
assert.equal(parsed.rows[0].totalGross, 150000);
for (const change of [
  { tanggal: "2026-02-30" },
  { mozarella: "1,5" },
  { qris: 200000 },
  { harga_mozarella: -1 },
  { harga_mozarella: "2.50" },
  { total_penjualan: 1 },
  { sumber_penjualan: "POS" },
])
  assert.equal(parseSalesCsv(make(change)).errors.length, 1);
assert.equal(
  parseSalesCsv(make({ harga_mozarella: 0, total_penjualan: 30000, qris: 0 })).rows[0].totalGross,
  30000,
);
assert.throws(() => readCsv('a,b\n"unclosed,b'), /petik/);
assert.throws(() => parseSalesCsv("tanggal,tanggal\n1,1"), /berulang/);
assert.throws(() => parseSalesCsv("tanggal,unknown\n1,1"), /tidak dikenal/);
assert.throws(
  () =>
    parseSalesCsv(
      encodeCsv([csvHeaders, ...Array.from({ length: 101 }, () => salesCsvValues(raw))]),
    ),
  /100/,
);
assert.equal(operationalProducts.length, 10);
console.log(
  "PASS: Indonesian dates and money, historical/zero prices, quantity/payment/total validation, manual-only import, BOM/CRLF/semicolon/quoted multiline CSV, formula-safe exports, malformed/oversized imports rejected.",
);

assert.ok(make().startsWith("\uFEFFsep=;\r\ntanggal;outlet;"));
assert.deepEqual(readCsv("\uFEFFsep=;\r\na;b\r\n1;2\r\n"), [
  ["a", "b"],
  ["1", "2"],
]);
assert.deepEqual(readCsv("sep=,\na,b\n1,2"), [
  ["a", "b"],
  ["1", "2"],
]);
const commaLegacy =
  csvHeaders.join(",") +
  "\n" +
  salesCsvValues({ ...raw, keterangan_pengeluaran: "Cash" }).join(",");
assert.deepEqual(parseSalesCsv(commaLegacy).errors, []);
console.log(
  "PASS: Excel delimiter hint and semicolon columns, legacy comma files, and both explicit separator declarations supported.",
);

const formerCrew = {
  active: false,
  employeeCode: "FORMER",
  fullName: "Former Crew",
  department: "OPERASIONAL OUTLET",
  position: "CREW OUTLET",
};
assert.equal(canImportOutletCrew(formerCrew), true);
assert.equal(canRecordOutletCrew(formerCrew), false);
assert.equal(canRecordOutletCrew({ ...formerCrew, active: true }), true);
for (const position of ["CREW OUTLET", "CREW BACKUP", "AREA SUPERVISOR"])
  assert.equal(canImportOutletCrew({ ...formerCrew, position }), true);
assert.equal(canImportOutletCrew({ ...formerCrew, employeeCode: " " }), false);
assert.equal(canImportOutletCrew({ ...formerCrew, position: "ADMIN" }), false);
assert.equal(canImportOutletCrew({ ...formerCrew, department: "OPERASIONAL GUDANG" }), false);
console.log(
  "PASS: historical crew eligibility accepts inactive outlet crew without relaxing manual input or role/code requirements.",
);

assert.equal(csvHeaders.length, 38);
assert.deepEqual(readCsv(salesCsvTemplate()), [salesExportHeaders]);
assert.equal(salesExportHeaders.length, 26);
assert.ok(!salesExportHeaders.some(h=>/^harga_/i.test(h)));
assert.deepEqual(salesExportHeaders.slice(0, 4), [
  "Tanggal",
  "Nama_Outlet",
  "kode_name",
  "Crew_Training",
]);
assert.ok(!salesExportHeaders.some((header) => ["Kode_Outlet", "ID_Crew"].includes(header)));
const namedExport = { ...raw, nama_outlet: "ANTAPANI", nama_crew: "YUDI" };
const currentExport = parseSalesCsv(encodeCsv([salesExportHeaders, salesExportValues(namedExport)]));
assert.deepEqual(currentExport.errors, []);
assert.equal(currentExport.rows[0].outlet, "ANTAPANI");
assert.equal(currentExport.rows[0].outletByName, true);
assert.equal(currentExport.rows[0].crew, "YUDI");
assert.equal(currentExport.rows[0].crewByCode, true);
const oldExport = parseSalesCsv(
  encodeCsv([
    csvHeaders.map((header) =>
      header === "outlet" ? "Kode_Outlet" : header === "crew" ? "ID_Crew" : header,
    ),
    salesCsvValues({ ...namedExport, outlet: "ATP", crew: "employee-id" }),
  ]),
);
assert.deepEqual(oldExport.errors, []);
assert.equal(oldExport.rows[0].outlet, "ATP");
assert.equal(oldExport.rows[0].crew, "employee-id");
const closed = {
  crew: "",
  status_operasional: "TUTUP",
  keterangan_operasional: "Libur outlet",
  mozarella: 0,
  sosis: 0,
  qris: 0,
  pengeluaran: 0,
  setoran_tunai: 0,
  total_penjualan: 0,
};
let closure = parseSalesCsv(make(closed));
assert.deepEqual(closure.errors, []);
assert.equal(closure.rows[0].operationalStatus, "TUTUP");
assert.equal(closure.rows[0].crew, "");
assert.equal(closure.rows[0].operationalNotes, "Libur outlet");
closure = parseSalesCsv(make({ ...closed, crew: "TUTUP", status_operasional: "" }));
assert.deepEqual(closure.errors, []);
assert.equal(closure.rows[0].operationalStatus, "TUTUP");
for (const extra of [
  { status_operasional: "INVALID" },
  { crew: "CREW A" },
  { mozarella: 1, total_penjualan: 10000 },
  { pengeluaran: 1 },
  { setoran_tunai: 1 },
  { adonan_terpakai: 1 },
  { crew_training: "TRAINING" },
  { crew: "TUTUP", status_operasional: "BUKA" },
])
  assert.ok(parseSalesCsv(make({ ...closed, ...extra })).errors.length);
assert.equal(parseSalesCsv(make()).rows[0].operationalStatus, "BUKA");
assert.ok(parseSalesCsv(make({ crew: "" })).errors.length);
console.log(
  "PASS: 26-column template without unit prices, legacy references, and daily closure validation.",
);
