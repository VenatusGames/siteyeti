import {advance,cadence,charge,due,invoiceKey,scheduledBill,scheduledItem} from "./billing-core.js";

// Plans retain their own cadence, approval and cancellation. Bill together
// when the first notice window opens, even if other lead times are shorter.
export function sameBill(p,q){
  return p.id===q.id||p.cycle!=="once"&&q.cycle!=="once"&&q.state==="active"&&
    p.clientId===q.clientId&&p.currency===q.currency&&p.next===q.next&&(!q.end||q.next<=q.end);
}
export function billGroups(plans){
  const groups=new Map();
  for(const p of plans){
    const key=JSON.stringify([p.clientId,p.currency,p.next,p.cycle==="once"?p.id:null]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(p);
  }
  return [...groups.values()];
}

export function buildIssue(plans,profile,date){
  const sorted=[...plans].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const p=sorted[0];
  if(!p||new Set(sorted.map(q=>q.id)).size!==sorted.length||
    sorted.some(q=>q.state!=="active"||!sameBill(p,q)||!Number.isSafeInteger(charge(q))||charge(q)<=0)||
    !sorted.some(q=>due(q,date)))throw Error("Review the schedules for this date.");
  const id=invoiceKey(p);
  // Keep the original anchor fields for existing invoice readers and rules.
  // The frozen line references, not the anchor, control grouped billing.
  const row=scheduledBill({...p,notice:Math.max(...sorted.map(q=>q.notice))},profile,date);
  const amount=sorted.reduce((n,q)=>n+charge(q),0);
  if(sorted.length>1){
    if(sorted.length>180||amount>99999999)throw Error("Combined bill exceeds checkout limits. Review the schedules.");
    const doc=JSON.parse(row.snapshot);
    doc.schedules=sorted.map(q=>({id:q.id,cycle:q.cycle,step:q.step,first:!q.source&&!q.count,tax:q.tax}));
    doc.items=sorted.map(q=>{
      const item=scheduledItem(q);
      return {...item,description:[cadence(q),item.description].filter(Boolean).join(" · ")};
    });
    const tax=doc.schedules.reduce((n,q)=>n+q.tax,0);
    doc.notes="Combined bill · "+sorted.length+" recurring services"+(tax?". Includes "+p.currency+" "+(tax/100).toFixed(2)+" tax.":"");
    row.snapshot=JSON.stringify(doc);
    if(new TextEncoder().encode(row.snapshot).length>690000)throw Error("Combined bill is too large. Review the descriptions.");
  }
  return {id,row,amount,reference:(sorted.length===1?p.name:sorted.length+" services")+" · "+p.next,
    updates:sorted.map(q=>({id:q.id,changes:advance(q,true)}))};
}

export function billServices(r){
  if(!r.planId)return [];
  const doc=JSON.parse(r.snapshot);
  if(!("schedules" in doc))return [{id:r.planId,cycle:r.cycle,step:r.step,first:r.first,tax:r.taxCents}];
  const list=doc.schedules;
  if(!Array.isArray(list)||list.length<2||list.length>180||list.length!==doc.items.length||
    list[0].id!==r.planId||new Set(list.map(s=>s.id)).size!==list.length||
    list.some(s=>typeof s.id!=="string"||!/^[a-zA-Z0-9_-]{1,110}$/.test(s.id)||s.cycle==="once"))
    throw Error("Invalid combined invoice");
  return list;
}
export function reminderPolicy(plans){
  const offsets=new Set(plans.flatMap(p=>p.reminders===""?[]:(p.reminders??"-3,0,3,7,14").split(",")));
  return {reminders:[...offsets].join(",")};
}
