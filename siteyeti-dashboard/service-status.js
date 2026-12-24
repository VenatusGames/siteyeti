import {doc,runTransaction,serverTimestamp} from "firebase/firestore";
import {billServices} from "./functions/group-billing.js";
import {charge} from "./functions/billing-core.js";
import {audit} from "./billing-store.js";

export const canCancel=plan=>plan?.state==="active"||plan?.state==="paused";
const changed=()=>Error("The service or billing schedule changed. Reopen the client profile and review it again.");

// A purchased renewal uses the work record's ID. When a schedule itself
// created the invoice, the frozen line identifies the originating schedule.
function scheduleId(item,clientId,invoice){
  if(item.kind!=="service"||item.billing==="once")throw changed();
  if(!item.invoiceId)return null;
  const prefix="invoice_"+item.invoiceId+"_";
  const index=Number(item.id.slice(prefix.length));
  if(!invoice||invoice.clientId!==clientId||invoice.state!=="paid"||
    !Number.isSafeInteger(index)||index<0||item.id!==prefix+index)throw changed();
  if(!invoice.planId)return item.id;
  const line=billServices(invoice)[index];
  if(!line?.first||line.cycle!==item.billing||!line.id)throw changed();
  return line.id;
}

function checkSchedule(plan,clientId,source){
  if(!plan||plan.clientId!==clientId||plan.source!==source||plan.cycle==="once")throw changed();
}

export function serviceSchedule(data,clientId,item){
  const invoice=item.invoiceId&&data.invoices.find(row=>row.id===item.invoiceId);
  const id=scheduleId(item,clientId,invoice);
  if(!id)return null;
  const plan=data.billPlans.find(p=>p.id===id);
  // Free items and historical payments can have no renewal.
  if(!plan&&!invoice.planId)return null;
  checkSchedule(plan,clientId,invoice.planId?"":item.invoiceId);
  return plan;
}

// Re-read the confirmed scope in the same transaction as cancellation.
// A competing invoice issue must force review, never silently expand the cutoff.
export async function changeServiceStatus({db,uid,client},item,status,expected,manual=null){
  if(!["active","paused","ended"].includes(status)||
    (item.status==="ended"&&status!=="ended")||(status===item.status&&!(status==="ended"&&canCancel(expected)))||
    (manual&&(expected||status!=="ended"||item.invoiceId)))throw changed();
  const clientId=client.id;
  const workRef=doc(db,"clients",clientId,"work",item.id);
  await runTransaction(db,async tx=>{
    const current=(await tx.get(workRef)).data();
    if(!current||current.revision!==item.revision||current.status!==item.status||
      current.invoiceId!==item.invoiceId||current.billing!==item.billing||current.name!==item.name)throw changed();
    const invoice=current.invoiceId&&(await tx.get(doc(db,"invoices",current.invoiceId))).data();
    const linked=scheduleId({...current,id:item.id},clientId,invoice);
    const id=linked||manual?.id;
    const ref=id&&doc(db,"billPlans",id);
    const plan=ref&&(await tx.get(ref)).data();
    const selected=expected||manual;
    if(plan||selected||invoice?.planId){
      checkSchedule(plan,clientId,(invoice?.planId||manual)?"":current.invoiceId);
      if(!selected||selected.id!==id||selected.revision!==plan.revision||selected.state!==plan.state||
        selected.next!==plan.next||selected.name!==plan.name||selected.currency!==plan.currency||
        charge(selected)!==charge(plan))throw changed();
    }
    const stamp={by:uid,updated:serverTimestamp()};
    tx.update(workRef,{...stamp,status,revision:current.revision+1});
    if(status==="ended"&&canCancel(plan)){
      tx.update(ref,{...stamp,state:"canceled",revision:plan.revision+1});
      audit(tx,{db,uid},id,"canceled",clientId,plan.currency,charge(plan),"Service terminated · "+plan.name+" · "+plan.next);
    }
  });
}
