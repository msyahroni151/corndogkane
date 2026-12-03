import type { Employee } from "@/generated/prisma/client";
import { jobLabel } from "@/lib/employee-management";
type Row = Pick<Employee,"id"|"fullName"|"employeeCode"|"nik"|"department"|"position"|"activityStatus"|"active"|"phone"|"employeeType"|"salaryBasis"|"baseSalary"|"employmentStatus"|"joinedAt"|"leftAt"|"bankName"|"bankAccountNumber"|"bankAccountName"|"notes">;
export async function employeeWorkbook(rows:Row[]) {
 const ExcelJS=(await import("exceljs")).default,workbook=new ExcelJS.Workbook();
 workbook.creator="Corndog Kane";
 const sheet=workbook.addWorksheet("Data Karyawan",{views:[{state:"frozen",ySplit:1}]});
 const fields: [keyof Row,string,number][]=[["id","ID Karyawan",18],["fullName","Nama Karyawan",32],["employeeCode","Kode Nama",18],["nik","NIK",23],["department","Departemen",28],["position","Jabatan",24],["activityStatus","Status",16],["phone","No. Telepon",22],["employeeType","Tipe Karyawan",18],["salaryBasis","Basis Gaji",18],["baseSalary","Gaji Pokok (Rp)",22],["employmentStatus","Status Kerja",20],["joinedAt","Tanggal Masuk",18],["leftAt","Tanggal Keluar",18],["bankName","Bank",20],["bankAccountNumber","No. Rekening",25],["bankAccountName","Atas Nama Rekening",32],["notes","Catatan",45]];
 sheet.columns=fields.map(([key,header,width])=>({key,header,width}));
 for(const source of rows){const values=Object.fromEntries(fields.map(([key])=>[key,source[key]??null]));values.position=jobLabel(source.position);values.activityStatus=source.activityStatus==="BLACKLIST"?"Blacklist":source.active?"Aktif":"Resign";sheet.addRow(values);}
 for(const key of ["id","employeeCode","nik","phone","bankAccountNumber"])sheet.getColumn(key).numFmt="@";
 for(const key of ["joinedAt","leftAt"])sheet.getColumn(key).numFmt="dd/mm/yyyy";
 sheet.getColumn("baseSalary").numFmt='"Rp" #,##0';
 sheet.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};
 sheet.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF3D5E4E"}};
 sheet.getRow(1).height=28;
 sheet.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,sheet.rowCount),column:fields.length}};
 sheet.eachRow(row=>{row.alignment={vertical:"middle",wrapText:true};});
 return new Uint8Array(await workbook.xlsx.writeBuffer());
}
