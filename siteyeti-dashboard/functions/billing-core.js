// Shared by the static dashboard and background invoicing. All amounts are integer cents.
// Dates are calendar days. Preserve the original anchor across short months and leap years.
export const cycles={once:"One-time",weekly:"Weekly",monthly:"Monthly",quarterly:"Quarterly",semiannual:"Every 6 months",annual:"Annually"};
export const dayMs=86400000;
export const day=d=>new Date(d).toISOString().slice(0,10);
export const shift=(date,n)=>day(Date.parse(date)+n*dayMs);
export function businessDate(time=new Date(),zone="America/New_York"){
  return new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(time);
}
export const cadence=p=>p.step>1?"Every "+p.step+(p.cycle==="weekly"?" weeks":" months"):cycles[p.cycle];
export function following(p,date=p.next){
  if(!date||p.cycle==="once")return "";
  const months={monthly:1,quarterly:3,semiannual:6,annual:12}[p.cycle];
  let next;
  if(p.cycle==="weekly")next=shift(date,7*p.step);
  else{
    const d=new Date(date);
    d.setUTCMonth(d.getUTCMonth()+months*p.step,1);
    const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
    d.setUTCDate(Math.min(p.anchor,last));
    next=day(d);
  }
  return p.end&&next>p.end?"":next;
}
export function advance(p,issued=false){
  const next=following(p);
  return {last:p.next,next,state:next?"active":"ended",discount:0,count:p.count+(issued?1:0),revision:p.revision+1};
}
export function due(p,today){
  return p.state==="active"&&!!p.next&&(!p.end||p.next<=p.end)&&shift(p.next,-p.notice)<=today;
}
export function scheduleDefaults(clientId,date){
  return {clientId,cycle:"monthly",step:1,next:date,anchor:Number(date.slice(-2)),state:"active",last:"",count:0,end:"",
    source:"",notice:7,grace:5,reminders:"-3,0,3,7,14",allowAuto:true,tax:0,discount:0,revision:1};
}
export const invoiceKey=p=>p.id+"_"+p.next;
export const charge=p=>p.cents-(p.discount||0)+p.tax;
export function scheduledInMonth(p,today){
  if(p.state!=="active")return 0;
  const month=today.slice(0,7);
  let amount=0;
  for(let d=p.next;d&&d.slice(0,7)<=month;d=following(p,d)){
    if(d.startsWith(month))amount+=d===p.next?charge(p):p.cents+p.tax;
  }
  return amount;
}
export function scheduledItem(p){
  const item={name:p.name,description:p.description,rate:((p.cents+p.tax)/100).toFixed(2),qty:"1",billing:"once"};
  if(p.discount)item.discount={type:"fixed",value:(p.discount/100).toFixed(2),label:"Period discount"};
  return item;
}
export function scheduledBill(p,client,today){
  if(!due(p,today))throw Error("Outside the invoice window.");
  const id=invoiceKey(p);
  const invoice={id,number:"B-"+p.id.slice(-8).toUpperCase()+"-"+p.next.replaceAll("-",""),
    clientId:p.clientId,client:client.name,email:client.email||"",sender:"siteYeti by VGDev LLC",contact:"vgdevmail@gmail.com",
    address:"",billing:"",issue:today,due:p.next,tax:"0",currency:p.currency,signatures:{},
    notes:cadence(p)+" · "+(p.source?"Renewal of previously approved service.":"Scheduled billing.")+(p.tax?" Includes "+p.currency+" "+(p.tax/100).toFixed(2)+" tax.":""),
    items:[scheduledItem(p)]};
  return {clientId:p.clientId,planId:p.id,period:p.next,first:!p.source&&!p.count,cycle:p.cycle,step:p.step,taxCents:p.tax,
    snapshot:JSON.stringify(invoice),revision:1,state:"open",paidAt:null};
}
export function paymentState(r){
  return r.settlement?.status||r.state;
}
export const signed=r=>!!(r.planId||r.contractId||(r.studioSignature&&r.clientSignature));
export const outstanding=r=>r.state==="open"&&["open","failed","processing","action"].includes(paymentState(r))&&signed(r);
export const payable=r=>outstanding(r)&&paymentState(r)!=="processing";
export function noticeFor(r,p,date){
  if(!payable(r))return;
  const i=JSON.parse(r.snapshot);
  if(!i.due||!r.clientId)return;
  const offset=(Date.parse(date)-Date.parse(i.due))/dayMs;
  if(!(p?.reminders??"-3,0,3,7,14").split(",").includes(String(offset)))return;
  const title=offset<0?"Upcoming payment":offset===0?"Payment due today":"Payment overdue";
  const instruction=offset>0?"Sign in to review your balance and payment options.":
    "Open Billing to check your total and autopay status. If the bill requires manual payment, you can pay there.";
  return {title,body:"Invoice "+i.number+" "+(offset>0?"was":"is")+" due "+i.due+". "+instruction,action:"Open billing"};
}
export function recurringStats(plans,currency,today){
  let yearly=0,forecast=0,lost=0;
  const until=shiftMonth(today,12);
  for(const p of plans){
    if(p.currency!==currency)continue;
    const annual=p.cents*({weekly:52,monthly:12,quarterly:4,semiannual:2,annual:1,once:0}[p.cycle]/p.step);
    if(p.state==="canceled")lost+=annual;
    if(p.state!=="active")continue;
    yearly+=annual;
    let d=p.next;
    for(let n=0;d&&d<until&&n<6000;n++,d=following(p,d))if(d>=today)forecast+=p.cents-(n===0?p.discount||0:0);
  }
  return {monthly:Math.round(yearly/12),annual:Math.round(yearly),forecast,lost:Math.round(lost)};
}
function shiftMonth(d,n){
  return following({cycle:"monthly",step:n,anchor:Number(d.slice(-2)),next:d});
}
