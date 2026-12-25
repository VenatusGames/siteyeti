import {FieldValue} from "firebase-admin/firestore";
import {businessDate,due,invoiceKey,noticeFor,payable} from "./billing-core.js";
import {sameBill,buildIssue,billGroups,billServices,reminderPolicy} from "./group-billing.js";
import {makeEmail} from "./notifications.js";

const stamp=()=>({updated:FieldValue.serverTimestamp(),by:"billing-scheduler"});
// Dashboard and scheduler race safely on the same plan revision and invoice ID.
export async function generate(db,id,date=businessDate(),expected){
  const plan=db.doc("billPlans/"+id);
  return db.runTransaction(async tx=>{
    const row=(await tx.get(plan)).data();
    if(!row||!due(row,date)||expected&&expected!==row.next)return false;
    const p={...row,id};
    const plans=p.cycle==="once"?[p]:(await tx.get(db.collection("billPlans")
      .where("clientId","==",p.clientId).where("next","==",p.next)))
      .docs.map(d=>({...d.data(),id:d.id})).filter(q=>sameBill(p,q));
    const [client,...existing]=await tx.getAll(db.doc("clients/"+p.clientId),...plans.map(q=>db.doc("invoices/"+invoiceKey(q))));
    if(!client.exists||existing.some(s=>s.exists))return false;
    const issue=buildIssue(plans,client.data(),date);
    const ref=db.doc("invoices/"+issue.id);
    tx.create(ref,{...issue.row,...stamp()});
    for(const u of issue.updates)tx.update(db.doc("billPlans/"+u.id),{...u.changes,...stamp()});
    tx.create(db.collection("billingLog").doc(),{...stamp(),clientId:p.clientId,target:ref.id,
      action:"issued",currency:p.currency,amount:issue.amount,fee:0,reference:issue.reference});
    return true;
  });
}
export async function runBilling(db,date=businessDate()){
  const active=await db.collection("billPlans").where("state","==","active").get();
  const errors=[];
  for(const group of billGroups(active.docs.map(d=>({...d.data(),id:d.id})))){
    const p=group.find(q=>due(q,date));
    if(!p)continue;
    try{await generate(db,p.id,date,p.next);}catch{errors.push(p.id);}
  }
  if(errors.length)throw Error("Billing failed for "+errors.length+" plans");
}

// A daily delivery key survives function restarts. The provider deduplicates
// overlapping deliveries if a worker stops between sending and saving confirmation.
export async function remind(db,ref,date,send,source){
  source??=await ref.get();
  const r=source.data(),rUpdate=source.updateTime;
  if(!/^[a-zA-Z0-9]{20}$/.test(r?.clientId||"")||r.stripeTest||!payable(r))return;
  // Use the scan for eligibility only. Revalidate the invoice and recipient before delivery.
  const services=billServices(r);
  const plans=services.length?await db.getAll(...services.map(s=>db.doc("billPlans/"+s.id))):[];
  if(plans.some(p=>p.data()?.clientId!==r.clientId))return;
  const notice=noticeFor(r,plans.length?reminderPolicy(plans.map(p=>p.data())):undefined,date);
  if(!notice)return;
  const profile=db.doc("clients/"+r.clientId);
  const marker=db.doc("billingDeliveries/"+ref.id+"_"+date);
  const [client,pref,done]=await db.getAll(profile,profile.collection("preferences").doc("notifications"),marker);
  const c=client.data();
  if(done.exists||!c?.active||!c.email||c.email.length>254||!/^[a-z0-9_+.%'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(c.email)||
    pref.exists&&pref.data().emailEnabled!==true)return;
  const [latest,recipient,settings]=await db.getAll(ref,profile,profile.collection("preferences").doc("notifications"));
  if(!latest.exists||!latest.updateTime.isEqual(rUpdate)||recipient.data()?.email!==c.email||!recipient.data().active||
    settings.exists&&settings.data().emailEnabled!==true)return;
  const sent=await send(makeEmail({kind:"billing",clientId:r.clientId,notice,to:c.email}),"billing/"+marker.id);
  if(sent===false)throw Error("Reminder rejected");
  await marker.set({invoiceId:ref.id,date,...stamp()});
}
export async function runReminders(db,send,date=businessDate()){
  const open=await db.collection("invoices").where("state","==","open").get();
  const errors=[];
  for(const d of open.docs){
    try{await remind(db,d.ref,date,send,d);}catch{errors.push(d.id);}
  }
  if(errors.length)throw Error("Billing reminders failed for "+errors.length+" invoices");
}
