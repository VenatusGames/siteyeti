import {doc,serverTimestamp} from "firebase/firestore";
import {amounts,frequencies} from "./amounts.js";

// Split the final payment in proportion to each line after item discounts.
// Largest remainders get the spare cents, with ties settled in invoice order.
export function paidLineAmounts(invoice){
  const {lines,subtotal,total}=amounts(invoice);
  if(!Number.isSafeInteger(total)||!Number.isSafeInteger(subtotal)||total<0||lines.some(line=>line.net<0))
    throw Error("Check the line amounts on this invoice before recording payment.");
  if(!subtotal)return lines.map(()=>0);
  const divisor=BigInt(subtotal);
  const shares=lines.map(({net},index)=>{
    const scaled=BigInt(net)*BigInt(total);
    return {index,cents:Number(scaled/divisor),remainder:scaled%divisor};
  });
  const cents=shares.map(s=>s.cents);
  const spare=total-cents.reduce((sum,n)=>sum+n,0);
  shares.sort((a,b)=>Number(b.remainder-a.remainder)||a.index-b.index);
  for(let i=0;i<spare;i++)cents[shares[i].index]++;
  return cents;
}

export function paidItems(invoiceId,invoice,started){
  const paid=paidLineAmounts(invoice);
  const invoiceNumber=String(invoice.number||invoiceId).trim().slice(0,160);
  return invoice.items.map((item,i)=>{
    const rate=Math.round(Number(item.rate||0)*100),units=Math.round(Number(item.qty)*1000);
    const details=String(item.description||"").trim().slice(0,4000);
    const name=String(item.name||"").trim().replace(/\s+/g," ").slice(0,160);
    if(!name&&!details&&!rate&&!item.free)return null;
    if(!Number.isInteger(units)||units<1||units>99999000||!Number.isInteger(rate)||rate<0||rate>9999999999)
      throw Error("Check the quantity and price on invoice line "+(i+1)+".");
    return {kind:"service",name:name||"Invoice item "+(i+1),details,productId:"",currency:invoice.currency,
      billing:frequencies.some(f=>f.key===item.billing)?item.billing:"once",status:"active",started,
      units,rate,free:!!item.free||rate===0,invoiceId,invoiceNumber,paidCents:paid[i]};
  });
}

// The signed snapshot and the rows derived from it are committed together.
// Never match by name: two identical lines can represent distinct purchases.
export async function syncInvoiceItems(tx,{db,id,uid,today},previous,changes){
  const paid=previous?.state==="paid";
  const adding=changes?.state==="paid"||(!previous?.clientId&&paid&&changes?.clientId);
  const removing=paid&&(!changes||changes.state==="open");
  if(!adding&&!removing)return;
  const clientId=changes?.clientId||previous.clientId;
  if(!clientId)return;
  const client=doc(db,"clients",clientId);
  if(adding&&!(await tx.get(client)).exists())return;
  const invoice=JSON.parse(previous.snapshot);
  const refs=invoice.items.map((_,i)=>doc(client,"work","invoice_"+id+"_"+i));
  const saved=await Promise.all(refs.map(ref=>tx.get(ref)));
  if(removing){
    saved.forEach((snap,i)=>{
      if(snap.data()?.invoiceId===id)tx.delete(refs[i]);
    });
    return;
  }
  const date=paid&&previous.paidAt?previous.paidAt.toDate():null;
  const started=date?new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,10):today();
  const items=paidItems(id,invoice,started);
  items.forEach((item,i)=>{
    if(!item)return;
    if(saved[i].exists())throw Error("A client item is already linked to this invoice line. Refresh the profile before paying.");
    tx.set(refs[i],{...item,by:uid,revision:1,updated:serverTimestamp()});
  });
}
