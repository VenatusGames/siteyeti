import {amounts} from "./amounts.js";

const newest=(a,b)=>(b.updated?.toMillis()||0)-(a.updated?.toMillis()||0)||
  (a.id<b.id?-1:a.id>b.id?1:0);

export function mergeFeeRows(a,b){
  const rows=new Map();
  for(const list of [a,b])for(const row of list)rows.set(row.id,row);
  return [...rows.values()].sort(newest);
}

// Keep the cache local to this subscription. Never reuse snapshots across accounts.
export function liveRows(key){
  const records=new Map();
  const read=d=>{
    const row={...d.data(),id:d.id};
    if(key==="invoices"){
      row.invoice=JSON.parse(row.snapshot);
      row.amount=amounts(row.invoice).total;
    }
    return row;
  };
  return snapshot=>{
    const changes=snapshot.docChanges?.();
    if(changes){
      for(const {doc,type} of changes){
        if(type==="removed")records.delete(doc.id);
        else records.set(doc.id,read(doc));
      }
    }else{
      records.clear();
      for(const doc of snapshot.docs)records.set(doc.id,read(doc));
    }
    return [...records.values()].sort(newest);
  };
}

// Full document badges and unread markers have their own update paths.
const pages={
  Overview:["clients","sites","invoices","proposals","billPlans","expenses","billingLog","autopayRequests","payments"],
  "Needs Attention":["clients","sites","invoices","proposals"],
  Sites:["clients","sites"],Analytics:["sites"],"Site Portal":["sites"],
  Calendar:["clients","invoices"],Projects:["clients"],Planning:[],Demos:[],
  Billing:["clients","invoices","billPlans","products","autopayRequests","billingLog","payments"],
  Documents:["clients","invoices","proposals","contractTemplates","proposalTemplates","payments"],
  Revenue:["clients","invoices","expenses","billingLog","billPlans"],
  Products:["products"],Email:["clients","emailTemplates"],Messages:["clients","rooms"],
  Settings:["clients","preferences"],Files:["clients"]
};
const profiles={
  Overview:["billPlans","billingLog","sites","proposals","expenses"],
  Billing:["billPlans","autopayRequests"],Overdue:["billPlans","autopayRequests"],
  Documents:["proposals"],Signed:["proposals"],"Sites & Tools":["sites"],
  Messages:["rooms"],Work:["products","billPlans"],Demos:[],Emails:[],Notes:[],Files:[],Access:[]
};
export function affectsPage(key,section,profile){
  if(section!=="Clients")return pages[section]?.includes(key)??true;
  if(["clients","prospects","invoices"].includes(key))return true;
  if(!profile)return key==="sites";
  return profiles[profile]?.includes(key)??true;
}

// Data and permission checks stay synchronous. Only DOM work is coalesced.
export function frameUpdates(paint,request=requestAnimationFrame,cancel=cancelAnimationFrame){
  const pending=new Set();
  let frame;
  const clear=()=>{
    if(frame!==undefined)cancel(frame);
    pending.clear();
    frame=undefined;
  };
  function schedule(key){
    pending.add(key);
    if(frame===undefined)frame=request(()=>{
      frame=undefined;
      const keys=[...pending];
      pending.clear();
      paint(keys);
    });
  }
  return {schedule,clear};
}
