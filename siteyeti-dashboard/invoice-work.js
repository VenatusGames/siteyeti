import {doc,serverTimestamp} from "firebase/firestore";
import {renewalPlans,profileItemsForBill} from "./functions/invoice-items.js";
export {renewalPlans,paidItems,paidLineAmounts} from "./functions/invoice-items.js";

// The signed snapshot and the rows derived from it are committed together.
// Never match by name: two identical lines can represent distinct purchases.
export async function syncInvoiceItems(tx,{db,id,uid,today,start},previous,changes){
  const paid=previous?.state==="paid";
  const adding=changes?.state==="paid"||(!previous?.clientId&&paid&&changes?.clientId);
  const removing=paid&&(!changes||changes.state==="open");
  if(!adding&&!removing)return;
  const clientId=changes?.clientId||previous.clientId;
  if(!clientId&&!adding)return;
  const invoice=JSON.parse(previous.snapshot);
  const date=paid&&previous.paidAt?previous.paidAt.toDate():null;
  const started=start||(date?new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,10):today());
  // Linking a historical payment must never issue retroactive renewals.
  const plans=previous.planId||(paid&&adding)?[]:renewalPlans(id,invoice,clientId,started);
  if(adding&&(!clientId||!(await tx.get(doc(db,"clients",clientId))).exists())){
    if(plans.length)throw Error("Link this invoice to a client before recording payment so renewals can start.");
    return;
  }
  const client=doc(db,"clients",clientId);
  const savedPlans=await Promise.all(plans.map(p=>tx.get(doc(db,"billPlans",p.id))));
  savedPlans.forEach((snap,i)=>{
    if(removing){
      if(snap.exists()&&snap.data().count)throw Error("Renewals have already been issued. Record a refund instead of undoing the original payment.");
    }else if(snap.exists())throw Error("A schedule already exists for this invoice. Review Billing first.");
  });
  const refs=invoice.items.map((_,i)=>doc(client,"work","invoice_"+id+"_"+i));
  const saved=await Promise.all(refs.map(ref=>tx.get(ref)));
  if(removing){
    savedPlans.forEach(snap=>{if(snap.exists())tx.delete(snap.ref);});
    saved.forEach((snap,i)=>{
      if(snap.data()?.invoiceId===id)tx.delete(refs[i]);
    });
    return;
  }
  plans.forEach(({id,plan})=>tx.set(doc(db,"billPlans",id),{...plan,by:uid,updated:serverTimestamp()}));
  const items=profileItemsForBill(id,previous,invoice,started);
  items.forEach((item,i)=>{
    if(!item)return;
    if(saved[i].exists())throw Error("A client item is already linked to this invoice line. Refresh the profile before paying.");
    tx.set(refs[i],{...item,by:uid,revision:1,updated:serverTimestamp()});
  });
}
