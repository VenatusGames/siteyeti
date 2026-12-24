import {billServices} from "./group-billing.js";
import {amounts,frequencies} from "./amounts.js";
import {scheduleDefaults,following} from "./billing-core.js";

// A document discount applies only to the first payment. Allocate the recurring
// tax by cycle so separate schedules add up to the signed renewal total.
export function renewalPlans(invoiceId,invoice,clientId,start){
  const a=amounts(invoice);
  const plans=[];
  for(const cycle of a.cycles){
    let cumulative=0,allocated=0;
    invoice.items.forEach((line,i)=>{
      if(line.billing!==cycle.key||!a.lines[i].net)return;
      const cents=a.lines[i].net;
      cumulative+=cents;
      const tax=Math.round((cycle.renewal-cycle.net)*cumulative/cycle.net)-allocated;
      allocated+=tax;
      const p={...scheduleDefaults(clientId,start),cycle:cycle.key,source:invoiceId,
        name:String(line.name||"Service").trim().slice(0,160),description:String(line.description||"").slice(0,4000),
        cents,tax,currency:invoice.currency};
      p.next=following(p);
      plans.push({id:"invoice_"+invoiceId+"_"+i,plan:p});
    });
  }
  return plans;
}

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

// Only a schedule's first standalone payment starts a service. An invoice
// can include both new subscriptions and renewals of already active work.
export function profileItemsForBill(id,row,invoice,date){
  const items=paidItems(id,invoice,date);
  if(!row.planId)return items;
  const services=billServices(row);
  return items.map((item,i)=>{
    const service=services[i];
    if(!item||!service?.first)return null;
    item.billing=service.cycle;
    if(service.step>1)item.details=("Billed every "+service.step+(service.cycle==="weekly"?" weeks. ":" months. ")+item.details).slice(0,4000);
    return item;
  });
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
