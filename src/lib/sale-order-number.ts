import type { Prisma } from "@/generated/prisma/client";
export async function allocateSaleOrderNumber(tx:Prisma.TransactionClient,outlet:{id:string;nameCode:string|null},date:string){
 const code=outlet.nameCode?.trim().toUpperCase()||"";
 const matches=/^[A-Z0-9]{2,8}$/.test(code)?await tx.$queryRaw<{n:bigint}[]>`SELECT count(*) n FROM outlets WHERE upper(trim("nameCode"))=${code}`:[];
 const token=Number(matches[0]?.n)===1?code:outlet.id.toUpperCase();
 const prefix=`PSN-${token}-${date.slice(8,10)}${date.slice(5,7)}${date.slice(2,4)}-`;
 const key=`sale-order:${outlet.id}:${date}`;
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
 const [counter]=await tx.$queryRaw<{value:number}[]>`
  INSERT INTO sequence_counters(name,value)
  SELECT ${key},COALESCE(MAX(substring("orderNumber" FROM length(${prefix})+1)::integer),0)+1
  FROM sale_transactions WHERE "orderNumber" LIKE ${prefix+"%"} AND substring("orderNumber" FROM length(${prefix})+1) ~ '^[0-9]+$'
  ON CONFLICT(name) DO UPDATE SET value=GREATEST(sequence_counters.value,EXCLUDED.value-1)+1 RETURNING value`;
 return prefix+String(counter.value).padStart(3,"0");
}
