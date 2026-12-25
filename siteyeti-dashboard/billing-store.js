import {collection,doc,runTransaction,serverTimestamp,getDocFromServer,getDocsFromServer,query,where} from "firebase/firestore";
import {advance,businessDate,due,invoiceKey,charge,paymentState,payable} from "./functions/billing-core.js";
import {buildIssue,sameBill} from "./functions/group-billing.js";

export function audit(tx,ctx,target,action,clientId,currency,amount,reference="",fee=0){
  tx.set(doc(collection(ctx.db,"billingLog")),{target,action,clientId:clientId||"",currency,amount,reference,fee,updated:serverTimestamp(),by:ctx.uid});
}

export async function writePlan(ctx,existing,action,values={}){
  const {db,uid}=ctx;
  const ref=existing?doc(db,"billPlans",existing.id):doc(collection(db,"billPlans"));
  const stamp={by:uid,updated:serverTimestamp()};
  await runTransaction(db,async tx=>{
    const old=(await tx.get(ref)).data();
    if((old?.revision||0)!==(existing?.revision||0))throw Error("The schedule changed. Reopen it to continue.");
    let patch=values;
    if(action==="skipped")patch=advance(old);
    else if(["active","paused","canceled"].includes(action))patch={state:action};
    const p={...old,...patch,revision:(old?.revision||0)+1};
    if(p.next&&p.next<=p.last)throw Error("The next date must be after the last issued or skipped period.");
    if(p.end&&p.end<p.next)throw Error("End date must include the next bill.");
    tx.set(ref,{...p,...stamp});
    audit(tx,ctx,ref.id,action,p.clientId,p.currency,charge(p),p.name+" · "+(action==="skipped"?old.next:p.next));
  });
}

export async function issuePlan(ctx,plan,today=businessDate()){
  const {db,uid}=ctx;
  // The web SDK cannot query in a transaction. Discover candidates from
  // the server, then re-read every member before advancing any schedule.
  const members=plan.cycle==="once"?[plan]:(await getDocsFromServer(query(collection(db,"billPlans"),
    where("clientId","==",plan.clientId),where("next","==",plan.next))))
    .docs.map(d=>({...d.data(),id:d.id})).filter(q=>sameBill(plan,q));
  const key=invoiceKey([...members].sort((a,b)=>a.id<b.id?-1:1)[0]||plan);
  return runTransaction(db,async tx=>{
    const current=await Promise.all(members.map(q=>tx.get(doc(db,"billPlans",q.id))));
    const plans=current.map(s=>({...s.data(),id:s.id}));
    const p=plans.find(q=>q.id===plan.id);
    if(!p||p.revision!==plan.revision||!due(p,today)||plans.some(q=>!sameBill(p,q)))return false;
    const profile=(await tx.get(doc(db,"clients",p.clientId))).data();
    if(!profile)return false;
    const issue=buildIssue(plans,profile,today);
    const existing=await Promise.all(plans.map(q=>tx.get(doc(db,"invoices",invoiceKey(q)))));
    if(existing.some(s=>s.exists()))return false;
    const stamp={by:uid,updated:serverTimestamp()};
    tx.set(doc(db,"invoices",issue.id),{...issue.row,...stamp});
    for(const u of issue.updates)tx.update(doc(db,"billPlans",u.id),{...u.changes,...stamp});
    audit(tx,ctx,issue.id,"issued",p.clientId,p.currency,issue.amount,issue.reference);
    return true;
  }).catch(async error=>{
    // A competing commit can advance the period before rules evaluate the stale write.
    if(error.code==="permission-denied"){
      const other=await getDocFromServer(doc(db,"invoices",key));
      if(other.data()?.clientId===plan.clientId&&other.data()?.period===plan.next)return false;
    }
    throw error;
  });
}
export function settlementChanges(row,status,method=""){
  const prior=paymentState(row);
  const allowed={open:["processing","failed","void","paid"],processing:["failed","open","paid"],failed:["processing","void","paid","open"],
    paid:["refunded","disputed","open"],disputed:["refunded","paid"]};
  if(!allowed[prior]?.includes(status))throw Error("Refresh billing before updating this payment.");
  const result={settlement:{status,method:method||row.settlement?.method||"",changed:serverTimestamp()}};
  if(status==="paid"&&prior!=="disputed"){
    if(!payable(row)&&prior!=="processing")throw Error("This invoice is not ready for payment.");
    if(!method)throw Error("Select how payment was received.");
    result.state="paid"; result.paidAt=serverTimestamp();
  }
  if(status==="open"&&prior==="paid"){
    result.state="open"; result.paidAt=null;
    result.settlement.method="";
  }
  return result;
}
export async function requestAutopay(ctx,plan,requested){
  const clientId=ctx.data.clients[0].id;
  const ref=doc(ctx.db,"autopayRequests",plan.id);
  await runTransaction(ctx.db,async tx=>{
    const current=(await tx.get(doc(ctx.db,"billPlans",plan.id))).data();
    if(!current||current.clientId!==clientId||current.revision!==plan.revision)throw Error("The schedule changed. Review the latest terms.");
    tx.set(ref,{clientId,requested,by:ctx.uid,updated:serverTimestamp()});
  });
}
