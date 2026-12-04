import { currentUser } from "@/lib/auth";
import { hasAction } from "@/lib/permission-actions";
import { getPrisma } from "@/lib/db";
import { employeeWorkbook } from "@/lib/employee-excel";
import { todayWib } from "@/lib/placements";
export const runtime = "nodejs";
export async function GET(request:Request) {
 const user=await currentUser();
 if(!user) return new Response("Silakan masuk kembali.",{status:401});
 if(!hasAction(user,"karyawan","export")) return new Response("Izin ekspor karyawan diperlukan.",{status:403});
 const q=(new URL(request.url).searchParams.get("q")||"").trim().slice(0,100);
 const rows=await getPrisma().employee.findMany({where:{isTrainee:false,...(q?{OR:["id","fullName","employeeCode","department"].map(key=>({[key]:{contains:q,mode:"insensitive" as const}}))}:{} )},orderBy:[{fullName:"asc"},{id:"asc"}],select:{id:true,fullName:true,employeeCode:true,nik:true,department:true,position:true,activityStatus:true,active:true,phone:true,employeeType:true,salaryBasis:true,baseSalary:true,employmentStatus:true,joinedAt:true,leftAt:true,bankName:true,bankAccountNumber:true,bankAccountName:true,notes:true}});
 const bytes=await employeeWorkbook(rows);
 return new Response(bytes,{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":`attachment; filename="Data-Karyawan-${todayWib()}.xlsx"`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
