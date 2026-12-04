import assert from "node:assert/strict";
import { payrollLines, payrollWageRows, type PayrollDay } from "../src/lib/payroll";
import { normalizePayrollDay } from "../src/lib/payroll-source";
import { canRecordOutletCrew } from "../src/lib/outlet-operations";
const day: PayrollDay = {id:"qa",employeeId:"trainee",date:new Date("2026-12-01T00:00:00Z"),role:"REGULER",status:"KERJA",shift:null,outletId:"outlet",outletName:"ANTAPANI",outletDailyRate:80000,location:null,startMinutes:720,endMinutes:1260,attendance:{status:"HADIR",checkInMinutes:725,checkOutMinutes:1260,checkInNextDay:false,checkOutNextDay:false}};
const calc=(d:PayrollDay,sales:Record<string,number>={})=>payrollLines([d],[],0,30000,sales)[0];
assert.equal(calc({...day,trainingMode:"WITH_LEADER"}).base,30000);
assert.equal(calc({...day,trainingMode:"INDEPENDENT"}).base,80000);
assert.equal(calc(day).base,80000);
assert.deepEqual(payrollWageRows([calc({...day,trainingMode:"WITH_LEADER"}),calc({...day,trainingMode:"INDEPENDENT"})],110000),[["Upah training dengan leader",30000],["Upah training mandiri",80000]]);
assert.deepEqual(payrollWageRows([calc(day)],80000),[["Upah dasar",80000]]);
assert.equal(calc({...day,trainingMode:"WITH_LEADER"}).fine,5000);
for(const trainingMode of ["WITH_LEADER","INDEPENDENT"]){
 const line=calc({...day,trainingMode});assert.equal(line.backup,0);assert.equal(line.standby,0);
 assert.equal(calc({...day,trainingMode,attendance:null}).base,0);
 assert.equal(calc({...day,trainingMode,attendance:{...day.attendance!,status:"ALPA",checkInMinutes:null,checkOutMinutes:null}}).base,0);
 assert.equal(calc({...day,trainingMode,status:"LIBUR"}).base,0);
}
assert.equal(calc({...day,trainingMode:"WITH_LEADER",outletName:"CIJERAH"}).base,30000);
assert.equal(calc({...day,trainingMode:"INDEPENDENT",outletName:"CIJERAH"},{"2026-12-01":900000}).base,100000);
assert.equal(calc({...day,trainingMode:"INDEPENDENT",outletName:"CIJERAH"},{"2026-12-01":700000}).base,95000);
assert.throws(()=>calc({...day,trainingMode:"INDEPENDENT",outletName:"CIJERAH"}),/Rekap omzet/);
for (const attendance of [null, {lateFineWaiver:null}, {lateFineWaiver:"disetujui"}]) {
  const old = {id:"existing",attendance: attendance && !attendance.lateFineWaiver ? {...attendance,lateFineWaiver:undefined} : attendance};
  assert.equal(JSON.stringify(normalizePayrollDay({...old,trainingMode:null,trainingLeaderId:null})),JSON.stringify(old));
  assert.notEqual(JSON.stringify(normalizePayrollDay({...old,trainingMode:"WITH_LEADER",trainingLeaderId:"leader"})),JSON.stringify(old));
}
const trainee={isTrainee:true,fullName:"Peserta manual",employeeCode:null,department:"OPERASIONAL OUTLET",position:"CREW OUTLET",active:true};
assert.equal(canRecordOutletCrew(trainee),true);
assert.equal(canRecordOutletCrew({...trainee,isTrainee:false}),false);
assert.equal(canRecordOutletCrew({...trainee,active:false}),false);
console.log("PASS: training tariff follows mode; attendance gates payment; regular late fines and Cijerah rates preserved; no leader allowance or standby duplication.");
