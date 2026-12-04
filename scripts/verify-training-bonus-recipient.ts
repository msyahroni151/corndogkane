import assert from "node:assert/strict";
import { resolveOutletBonusRecipient } from "../src/lib/outlet-bonus-recipient";
const row={crewId:"trainee",crewName:"Trainee",date:new Date("2026-12-01T00:00:00Z"),outletId:"outlet"};
const leader={id:"leader",fullName:"Leader",isTrainee:false,position:"LEADER CREW"};
let trainee=true,mode="WITH_LEADER",outlet="outlet",working=true,leaderPresent=true;
const tx={employee:{findUnique:async()=>({id:row.crewId,fullName:row.crewName,isTrainee:trainee})},$executeRaw:async()=>1,schedule:{findUnique:async({where}:any)=>where.employeeId_date.employeeId==="trainee"?{status:working?"KERJA":"LIBUR",outletId:outlet,trainingMode:mode,trainingLeader:leader}:leaderPresent?{status:"KERJA",outletId:"outlet",role:"BACKUP"}:null}} as any;
async function main(){
 assert.deepEqual(await resolveOutletBonusRecipient(tx,row),{employeeId:"leader",employeeName:"Leader"});
 mode="INDEPENDENT";assert.deepEqual(await resolveOutletBonusRecipient(tx,row),{employeeId:"trainee",employeeName:"Trainee"});
 trainee=false;mode="WITH_LEADER";assert.equal((await resolveOutletBonusRecipient(tx,row)).employeeId,"trainee");trainee=true;
 leaderPresent=false;assert.equal((await resolveOutletBonusRecipient(tx,row)).employeeId,"leader");leaderPresent=true;
 leader.position="CREW OUTLET";await assert.rejects(()=>resolveOutletBonusRecipient(tx,row),/leader pendamping/);leader.position="LEADER CREW";
 outlet="other";await assert.rejects(()=>resolveOutletBonusRecipient(tx,row),/outlet dan tanggal/);outlet="outlet";
 working=false;await assert.rejects(()=>resolveOutletBonusRecipient(tx,row),/outlet dan tanggal/);working=true;
 mode="UNKNOWN";await assert.rejects(()=>resolveOutletBonusRecipient(tx,row),/jenis training/);
 console.log("PASS: supervised training bonus belongs to leader; independent bonus belongs to trainee; regular crew unchanged; invalid/missing work assignments rejected.");
}
main().catch(e=>{console.error(e);process.exitCode=1;});
