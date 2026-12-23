import {FieldValue} from "firebase-admin/firestore";
import {advance,businessDate,charge,due,invoiceKey,noticeFor,scheduledBill} from "./billing-core.js";
import {makeEmail} from "./notifications.js";

const stamp=()=>({updated:FieldValue.serverTimestamp(),by:"billing-scheduler"});
// Dashboard and scheduler race safely on the same plan revision and invoice ID.
export async function generate(db,id,date=businessDate()){
  const plan=db.doc("billPlans/"+id);
  return db.runTransaction(async tx=>{
    const row=(await tx.get(plan)).data();
    if(!row||!due(row,date))return false;
    const p={...row,id};
    const ref=db.doc("invoices/"+invoiceKey(p));
    const [client,existing]=await tx.getAll(db.doc("clients/"+p.clientId),ref);
    if(!client.exists||existing.exists)return false;
    tx.create(ref,{...scheduledBill(p,client.data(),date),...stamp()});
    tx.update(plan,{...advance(p,true),...stamp()});
    tx.create(db.collection("billingLog").doc(),{...stamp(),clientId:p.clientId,target:ref.id,
      action:"issued",currency:p.currency,amount:charge(p),fee:0,reference:p.name+" · "+p.next});
    return true;
  });
}
export async function runBilling(db,date=businessDate()){
  const active=await db.collection("billPlans").where("state","==","active").get();
  const errors=[];
  for(const d of active.docs){
    if(!due(d.data(),date))continue;
    try{await generate(db,d.id,date);}catch{errors.push(d.id);}
  }
  if(errors.length)throw Error("Billing failed for plans "+errors.join(", "));
}

// A daily delivery key survives function restarts. The provider deduplicates
// overlapping deliveries if a worker stops between sending and saving confirmation.
export async function remind(db,ref,date,send){
  const r=(await ref.get()).data();
  if(!r?.clientId||r.state!=="open")return;
  const profile=db.doc("clients/"+r.clientId);
  const marker=db.doc("billingDeliveries/"+ref.id+"_"+date);
  const [client,pref,done,plan]=await db.getAll(profile,profile.collection("preferences").doc("notifications"),marker,
    ...(r.planId?[db.doc("billPlans/"+r.planId)]:[]));
  const c=client.data();
  if(done.exists||!c?.active||!c.email||pref.data()?.emailEnabled===false)return;
  const notice=noticeFor(r,plan?.data(),date);
  if(!notice)return;
  const [latest,recipient,settings]=await db.getAll(ref,profile,profile.collection("preferences").doc("notifications"));
  if(latest.data()?.revision!==r.revision||recipient.data()?.email!==c.email||!recipient.data().active||settings.data()?.emailEnabled===false)return;
  const sent=await send(makeEmail({kind:"billing",clientId:r.clientId,notice,to:c.email}),"billing/"+marker.id);
  if(sent===false)throw Error("Reminder rejected");
  await marker.set({invoiceId:ref.id,date,...stamp()});
}
export async function runReminders(db,send,date=businessDate()){
  const open=await db.collection("invoices").where("state","==","open").get();
  const errors=[];
  for(const d of open.docs){
    try{await remind(db,d.ref,date,send);}catch{errors.push(d.id);}
  }
  if(errors.length)throw Error("Billing reminders failed for "+errors.length+" invoices");
}
