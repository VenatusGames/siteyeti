import {form} from "./clients.js";
import {isOverdue as late} from "./client-balances.js";
import {checkout,offerAutopay} from "./stripe-checkout.js";
import {canRecordCash,checkoutLabel} from "./document-cards.js";
import {authorizedNext,checkoutAction,eligible,canCollectAll} from "./functions/payment-policy.js";
import {billGroups,billServices} from "./functions/group-billing.js";
import {renewalPlans} from "./invoice-work.js";
import {matchesQuery} from "./list-search.js";
import {writePlan,issuePlan,settlementChanges,requestAutopay} from "./billing-store.js";
import {cycles,cadence,charge,scheduleDefaults,businessDate,due,following,shift,recurringStats,payable,paymentState,outstanding,scheduledInMonth} from "./functions/billing-core.js";

export const billingState=()=>({tab:"Overview",client:"",currency:"",queries:new Map(),checked:new Set()});
const dateLabel=date=>date?new Date(date+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"No deadline";
const timeLabel=t=>t?.toDate().toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"})||"Saving…";
const sum=(rows,fn)=>rows.reduce((v,r)=>v+fn(r),0);
const opt=(value,label,selected,h)=>'<option value="'+h(value)+'" '+(value===selected?'selected':'')+'>'+h(label)+'</option>';
const field=(label,name,type,value,h,attrs="")=>'<label>'+label+'<input type="'+type+'" name="'+name+'" value="'+h(value)+'" '+attrs+'></label>';
const stat=(name,value)=>'<div><small>'+name+'</small><strong>'+value+'</strong></div>';
const button=(label,action,id="",cls="")=>'<button type="button" class="'+cls+'" data-bill="'+action+'" data-key="'+id+'">'+label+'</button>';
const flag=(text,type="open")=>'<span class="tag '+type+'">'+text+'</span>';
const empty=text=>'<p class="ledger-empty">'+text+'</p>';
const statuses={paid:"Paid",open:"Awaiting payment",failed:"Failed",processing:"Processing",void:"Waived",refunded:"Refunded",disputed:"Disputed",
  returned:"Bank return",lost:"Dispute lost",action:"Authentication needed",
  paused:"Paused",active:"Active",ended:"Completed",canceled:"Canceled",created:"Created",updated:"Updated",resolved:"Resolved",issued:"Issued",skipped:"Skipped"};
const requested=(data,p)=>data.autopayRequests?.some(a=>a.id===p.id&&a.requested);
const byDate=(a,b)=>a.next.localeCompare(b.next);

export async function issueReady(ctx,state){
  const date=businessDate();
  for(const group of billGroups(ctx.data.billPlans.filter(p=>p.state==="active"))){
    const plan=group.find(p=>due(p,date));
    if(!plan)continue;
    const key=plan.id+"/"+plan.revision+"/"+date;
    if(state.checked.has(key)||!ctx.data.clients.some(c=>c.id===plan.clientId))continue;
    state.checked.add(key);
    try{await issuePlan(ctx,plan,date);}
    catch(error){
      if(["aborted","deadline-exceeded","unavailable"].includes(error.code))state.checked.delete(key);
      ctx.toast("Could not issue "+plan.name+". "+error.message);
    }
  }
}

function planEditor(ctx,view,p){
  const {data,escapeText:h,currencies,money}=ctx;
  const clients=[...data.clients].sort((a,b)=>a.name.localeCompare(b.name));
  if(!clients.length)return ctx.toast("Create a client profile first.");
  const products=data.products.filter(x=>x.cents>0&&!x.free);
  const item=p||{...scheduleDefaults(view.client||clients[0].id,businessDate()),currency:view.currency||money};
  const option=(v,label,selected)=>opt(v,label,selected,h);
  const date=(label,key,required)=>field(label,key,"date",item[key],h,(required?"required ":"")+'max="9998-12-31" min="'+(item.last?shift(item.last,1):"2000-01-01")+'"');
  const box=form(p?"Edit Schedule":"New Bill",
    (p?'<p>'+h(clients.find(c=>c.id===p.clientId)?.name||"Former client")+' · Changes apply to future invoices only.</p>':
     '<label>Client<select name="client" required>'+clients.map(c=>option(c.id,c.name,item.clientId)).join("")+'</select></label>'+
     '<label>Start from a Product<select name="product"><option value="">Custom Item</option>'+products.map(x=>option(x.id,x.name,"")).join("")+'</select></label>')+
    field("Service or Purchase","name","text",p?.name||"",h,'required maxlength="160"')+
    '<label>Description<textarea name="description" maxlength="4000" rows="2">'+h(p?.description||"")+'</textarea></label>'+
    '<div class="expense-fields">'+field("Price per Bill","amount","number",p?(p.cents/100).toFixed(2):"",h,'min="0.01" max="99999999.99" step="0.01" required')+
    '<label>Currency<select name="currency">'+currencies.map(c=>option(c,c,item.currency)).join("")+'</select></label>'+
    '<label>Frequency<select name="cycle">'+Object.entries(cycles).map(([v,label])=>option(v,label,item.cycle)).join("")+'</select></label>'+
    field("Repeat Every (units)","step","number",item.step,h,'min="1" max="36" required')+
    date(p?"Next Due Date":"First Due Date","next",true)+date("End Date (optional)","end",false)+
    field("Issue Days before Due","notice","number",item.notice,h,'min="0" max="90" required')+
    field("Grace Period in Days","grace","number",item.grace,h,'min="0" max="90" required')+
    field("Tax per Bill","tax","number",(item.tax/100).toFixed(2),h,'min="0" step="0.01" required')+
    field("Next Bill Discount Only","discount","number",(item.discount/100).toFixed(2),h,'min="0" step="0.01" required')+
    '<label>Autopay for Renewals<select name="allowAuto">'+option("yes","Allow Client Opt-In",item.allowAuto?"yes":"no")+option("no","Manual Only",item.allowAuto?"yes":"no")+'</select></label></div>'+
    field("Reminder Days Relative to Deadline","reminders","text",item.reminders,h,'maxlength="48"')+
    '<small>Use −3 for three days before, 0 for the due date and 7 for a week after. Earlier reminders are skipped if the invoice has not been issued. Leave blank to disable reminders. Times use New York time.</small>'+
    '<p class="billing-hint" role="status"></p><label class="bill-check"><input name="confirmed" type="checkbox" required> This client has agreed to these charges. Bills in the issue window appear immediately without another signature.</label>',
    async v=>{
      const cycle=v.cycle,step=Number(v.step||1),name=v.name.trim(),tax=Math.round(Number(v.tax)*100),cents=Math.round(Number(v.amount)*100);
      const discount=Math.round(Number(v.discount)*100);
      if(!name||tax>cents||discount>=cents)throw Error("Enter a name and check the price, discount and tax. To waive a period, use Skip next.");
      const offsets=v.reminders.trim().replaceAll("−","-").split(",").map(x=>x.trim()).filter(Boolean);
      if(offsets.length>12||offsets.some(x=>!/^[-]?\d{1,2}$/.test(x)))throw Error("Use up to 12 day offsets between −99 and 99.");
      const values={...item,name,description:v.description.trim(),cycle,step,next:v.next,anchor:v.next===item.next?item.anchor:Number(v.next.slice(-2)),
        end:cycle==="once"?"":v.end,cents,tax,currency:v.currency,notice:Number(v.notice),grace:Number(v.grace),allowAuto:cycle!=="once"&&v.allowAuto==="yes",
        reminders:[...new Set(offsets.map(Number))].join(",")};
      delete values.id;
      values.discount=discount;
      if(!p)values.clientId=v.client;
      if(values.next<businessDate()&&!confirm("Start in the past? All missed periods through the issue window will be invoiced."))throw Error("Choose a later date.");
      await writePlan(ctx,p,p?"updated":"created",values);
      view.currency=v.currency;
      ctx.toast(p?"Schedule updated":"Billing schedule saved");
      ctx.render();
    });
  box.classList.add("billing-dialog");
  const f=box.querySelector("form").elements;
  const refresh=()=>{
    const cycle=f.cycle.value;
    f.step.disabled=!["weekly","monthly"].includes(cycle);
    f.step.closest("label").hidden=f.step.disabled;
    f.step.closest("label").firstChild.textContent=cycle==="weekly"?"Repeat Every (weeks)":"Repeat Every (months)";
    f.end.disabled=f.allowAuto.disabled=cycle==="once";
    if(!f.next.value||!f.notice.checkValidity()||!f.step.checkValidity())return;
    const next=following({cycle,step:f.step.disabled?1:Number(f.step.value),anchor:f.next.value===item.next?item.anchor:Number(f.next.value.slice(-2)),next:f.next.value,end:f.end.value});
    const issue=shift(f.next.value,-Number(f.notice.value));
    const total=Math.round(f.amount.valueAsNumber*100)+Math.round((f.tax.valueAsNumber||0)*100);
    const first=total-Math.round((f.discount.valueAsNumber||0)*100);
    const amount=n=>Number.isFinite(n)&&n>0?ctx.price(n,f.currency.value)+" ":"";
    box.querySelector('[role="status"]').textContent=(issue<=businessDate()?"Issue immediately":"Issue "+dateLabel(issue))+" · "+amount(first)+"due "+dateLabel(f.next.value)+(next?" · "+amount(total)+"renews "+dateLabel(next):" · Final bill");
  };
  if(f.product)f.product.onchange=()=>{
    const x=products.find(t=>t.id===f.product.value);
    if(x){f.namedItem("name").value=x.name;f.description.value=x.description;f.amount.value=(Math.round(x.cents*x.units/1000)/100).toFixed(2);f.currency.value=x.currency;f.cycle.value=x.billing;f.step.value=1;refresh();}
  };
  box.querySelector("form").oninput=refresh;
  refresh();
}

export function recordPayment(ctx,row,action){
  if(row.stripeTest||row.stripeLive)return ctx.toast("Stripe payments are reconciled by the server.");
  const cash=action==="cash";
  if(cash){
    if(!canRecordCash(row))return ctx.toast("Check the invoice status before recording cash.");
    action="paid";
  }
  const {price,escapeText:h,changeInvoice}=ctx;
  const i=row.invoice,prior=paymentState(row);
  const paying=action==="paid"&&prior!=="disputed";
  const review=["disputed","refunded"].includes(action);
  const names={paid:paying?"Record Payment":"Resolve Dispute",refunded:"Record Full Refund",disputed:"Flag Dispute",void:"Waive Invoice",processing:"Payment Processing",failed:"Record Failed Payment",open:prior==="paid"?"Reverse Payment":"Reset to Unpaid"};
  const start=businessDate();
  const recurring=paying&&!row.planId&&renewalPlans(row.id,i,row.clientId,start).length>0;
  if(recurring&&!ctx.data.clients.some(c=>c.id===row.clientId))
    return ctx.toast("Link the invoice under Clients > Billing before recording payment so renewals can start.");
  const message={paid:paying?"Confirm the full amount was received outside the portal.":"Confirm the dispute was resolved in our favor.",
    void:"The client will owe nothing for this invoice. Future schedules continue.",refunded:"Record a refund already sent outside the portal. Review active services and cancel future billing separately.",
    open:prior==="paid"?"Reversing removes the related purchases and unissued schedules. Use only to correct a recording error.":"Confirm that no payment is still in progress."};
  const box=form(cash?"Mark Paid in Cash":names[action],'<div class="split"><h3>'+h(i.client)+' · '+h(i.number)+'</h3><strong>'+price(row.amount,i.currency)+'</strong></div>'+
    '<p>'+h(cash?"Confirm you received the full amount in cash. This records payment without charging Stripe.":message[action]||"Record the external payment status. No funds will move.")+'</p>'+
    (paying&&!cash?'<label>Payment Method<select name="method">'+(row.amount?["Bank transfer","Check","Cash","Other"]:["No charge"]).map(x=>'<option>'+x+'</option>').join("")+'</select></label>'+
      field("Processing Fee (admin only)","fee","number","0.00",h,'step="0.01" min="0" max="'+row.amount/100+'" required'):"")+
    (recurring?field("First Service Period Starts","start","date",start,h,'required min="2000-01-01" max="9998-01-01"')+
      '<div class="billing-hint renewal-preview" aria-live="polite"></div><small>The first period is covered. Future invoices are automatic. Autopay requires separate client approval.</small>':"")+
    (cash&&row.planId?'<p>This settles only this invoice. Any existing schedule continues unchanged.</p>':"")+
    (review?field("Assigned Reviewer (admin only)","reviewer","text",ctx.reviewer||"",h,'required maxlength="60"'):"")+
    field("Reference or Reason (admin only)","reference","text","",h,'maxlength="'+(review?160:240)+'" '+(paying?"":"required"))+
    '<small>Use a reference only. Never enter card or bank details.</small>',async v=>{
      if(!paying&&!v.reference.trim())throw Error("Add a reason for this change.");
      if(v.start&&renewalPlans(row.id,i,row.clientId,v.start).some(x=>x.plan.next<=businessDate())&&!confirm("This service period has elapsed. Generate missed renewals?"))throw Error("Review the service start date.");
      if(review&&!v.reviewer.trim())throw Error("Assign someone to review this payment.");
      const reference=(review?"Review by "+v.reviewer.trim()+" · ":"")+v.reference.trim();
      await changeInvoice(row.id,row.revision,settlementChanges(row,action,cash?"Cash":v.method),{reference,start:v.start,fee:Math.round(Number(v.fee||0)*100)});
      ctx.toast(recurring?"Payment recorded. Renewal schedules started.":cash?"Cash payment recorded.":"Billing updated");
    });
  box.classList.add("billing-dialog");
  box.querySelector(".primary").textContent=cash?"Confirm Cash Payment":names[action];
  if(recurring){
    const input=box.querySelector("[name=start]");
    const preview=box.querySelector(".renewal-preview");
    input.oninput=()=>{
      if(!input.value||!input.validity.valid){preview.textContent="Choose a valid service start date.";return;}
      const plans=renewalPlans(row.id,i,row.clientId,input.value);
      preview.innerHTML="<strong>Next Renewals</strong>"+plans.map(({plan})=>
        '<div><div class="split"><strong>'+h(plan.name)+'</strong><span>'+h(price(charge(plan),i.currency))+'</span></div>'+
        '<small>'+h(cadence(plan))+' · Due '+dateLabel(plan.next)+'</small></div>').join("");
    };
    input.oninput();
  }
}
export function reviewPayment(ctx,row){
  if(checkoutAction(ctx.payments,row))return checkout(ctx,row);
  if(!payable(row))return ctx.toast("This balance is no longer payable.");
  const {price,btn,escapeText:h}=ctx,i=row.invoice;
  const dialog=document.createElement("dialog");
  dialog.className="product-dialog billing-dialog";
  dialog.innerHTML='<h2>Payment Options</h2><div class="row"><strong>'+h(i.number)+'</strong><strong>'+price(row.amount,i.currency)+'</strong></div>'+
    '<p>Due '+dateLabel(i.due)+' · '+h(i.currency)+'</p><p class="billing-hint">Online checkout is unavailable for this invoice. Contact siteYeti for payment instructions. If you already submitted payment, check its status before paying again.</p>'+
    '<div class="tools"><button>Close</button>'+btn("Ask for Payment Instructions","bill-contact",row.id,"primary")+'</div>';
  dialog.querySelectorAll("button").forEach(b=>b.onclick=()=>dialog.close());
  dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
}
export async function downloadReceipt(ctx,row){
  const {receiptPDF}=await import(new URL("contract-pdf.js"+ctx.editorQuery,location.href).href);
  const i=row.invoice;
  if(!row.paidAt)return ctx.toast("Receipt is still being saved.");
  await receiptPDF({number:i.number,client:i.client,date:timeLabel(row.paidAt),amount:ctx.price(row.amount,i.currency),
    currency:i.currency,method:row.settlement?.method||"External payment",
    status:paymentState(row)==="paid"&&row.stripeRefunded?"Partially refunded":statuses[paymentState(row)],
    names:i.items.map(x=>x.name||"Service")},()=>ctx.data.invoices.some(x=>x.id===row.id&&x.revision===row.revision));
}
function currenciesOf(rows,plans){
  return [...new Set([...rows.map(r=>r.invoice.currency),...plans.map(p=>p.currency)])];
}
function paymentLabel(automatic,online,count){
  if(!online?.plansReady||!online.owner)return '<small>Checking autopay…</small>';
  if(automatic)return '<small class="payment-mode">Autopay on Due Date</small>';
  return '<small class="payment-mode manual">Pay Manually'+(count>1?" · No shared autopay for this bill":"")+'</small>';
}

function autopayPrompt(ctx,plans,currency){
  const options=plans.filter(p=>offerAutopay(ctx.payments,p));
  if(!options.length)return "";
  const single=options.length===1;
  const label=single?"Autopay for "+ctx.escapeText(options[0].name):"Set Up Autopay for "+options.length+" Services";
  return '<div class="autopay-offer"><div><strong>'+label+'</strong>'+
    '<small>Use one payment method for future bills. Already issued invoices are excluded.</small></div>'+
    (options.length<=100?ctx.btn("Set Up Autopay",single?"portal-autopay":"portal-autopay-all",single?options[0].id:currency,"primary"):"")+
    (!single?ctx.btn("Choose Services","portal-methods",currency):"")+'</div>';
}

export function billingSummary(ctx,clientId,portal){
  const {data,price,btn}=ctx;
  const rows=data.invoices.filter(r=>r.clientId===clientId&&r.state!=="draft");
  const plans=(data.billPlans||[]).filter(p=>p.clientId===clientId&&p.state==="active").sort(byDate);
  if(!rows.length&&!plans.length)return "";
  const content=currenciesOf(rows,plans).map(currency=>{
    const invoices=rows.filter(r=>r.invoice.currency===currency);
    const active=plans.filter(p=>p.currency===currency);
    const open=invoices.filter(payable).sort((a,b)=>(a.invoice.due||"").localeCompare(b.invoice.due||""));
    const failed=open.filter(r=>paymentState(r)==="failed").length;
    const pending=invoices.some(r=>paymentState(r)==="processing");
    const lifetime=sum(invoices.filter(r=>r.state==="paid"&&paymentState(r)!=="refunded"),r=>r.amount-(r.stripeRefunded||0)-(r.stripeReversed||0));
    const stats=recurringStats(active,currency,businessDate());
    const money=n=>price(n,currency);
    return '<div class="billing-numbers">'+stat("Outstanding · "+currency,money(sum(open,r=>r.amount)))+
      stat(failed?failed+" Failed · Earliest Due":open.length?"Earliest Due":pending?"Payment Status":"Next Scheduled",open.length?dateLabel(open[0].invoice.due):pending?"Processing":active.length?dateLabel(active[0].next):"All clear")+
      (portal?stat("Upcoming Bills",String(billGroups(active).length)):stat("Monthly Equivalent",money(stats.monthly))+stat("Lifetime Paid",money(lifetime)))+'</div>'+
        (!portal?'<small>Annualized '+money(stats.annual)+' · '+active.filter(p=>requested(data,p)).length+' autopay requests · '+(active.length?"Next bill "+dateLabel(active[0].next):"No active schedules")+'</small>':autopayPrompt(ctx,active,currency));
  }).join("");
  return '<section class="panel billing-overview"><div class="split"><h2>Billing</h2>'+btn(portal?"View Billing":"Manage",portal?"portal-nav":"billing-client",portal?"Billing":clientId,"link")+'</div>'+content+'</section>';
}
export function forecastPanel(ctx,currency){
  const {data,price}=ctx;
  const profiles=new Set(data.clients.map(c=>c.id));
  const v=recurringStats(data.billPlans.filter(p=>profiles.has(p.clientId)),currency,businessDate());
  const money=n=>price(n,currency);
  return '<section class="panel billing-overview"><h2>Recurring Revenue</h2><div class="billing-numbers">'+
    stat("Monthly Equivalent",money(v.monthly))+stat("Annualized",money(v.annual))+stat("Scheduled · Next 12 Months",money(v.forecast))+stat("Canceled · Annualized",money(v.lost))+
    '</div><p>Forecast includes future unissued bills, including one-time schedules. Rates exclude tax and paused plans.</p></section>';
}
function autoDialog(ctx,p){
  const enabled=requested(ctx.data,p);
  const dialog=form(enabled?"Withdraw Autopay Request":"Request Autopay Setup",
    '<h3>'+ctx.escapeText(p.name)+'</h3><p>'+ctx.price(charge(p),p.currency)+' · '+cadence(p)+' · Next due '+dateLabel(p.next)+'</p>'+
    '<p>This only '+(enabled?'withdraws your request for follow-up':'asks siteYeti to contact you when online autopay is available')+'. No payment method is saved or authorized. Continue to pay manually.</p>',
    async()=>{await requestAutopay(ctx,p,!enabled);ctx.toast(enabled?"Request withdrawn":"Request saved. Autopay is still off.");});
  dialog.querySelector(".primary").textContent=enabled?"Withdraw Request":"Request Setup";
}

export function billingPage(ctx,view,portal,content,actions){
  const {data,price,btn,escapeText:h,currencies,money,render,toast}=ctx;
  ctx.listSearch.hide();
  const today=businessDate();
  const tabs=portal?["Overview","Payment Methods","Payment History"]:["Overview","Recurring Bills","Transactions","Past Due"];
  if(!tabs.includes(view.tab))view.tab="Overview";
  const tab=view.tab;
  const owner=id=>data.clients.find(c=>c.id===id)?.name||"Former client";
  const scoped=x=>portal?x.clientId===data.clients[0].id:!view.client||x.clientId===view.client;
  const bills=data.invoices.filter(x=>scoped(x)&&x.state!=="draft");
  const plans=data.billPlans.filter(scoped);
  const available=currenciesOf(bills,plans);
  const choices=portal?(available.length?available:["USD"]):currencies;
  const currency=choices.includes(view.currency)?view.currency:available.includes(money)?money:available[0]||choices[0];
  const fmt=n=>price(n,currency);
  const rows=bills.filter(x=>x.invoice.currency===currency);
  const schedules=plans.filter(p=>p.currency===currency).sort(byDate);
  const active=schedules.filter(p=>p.state==="active"&&data.clients.some(c=>c.id===p.clientId));
  const open=rows.filter(outstanding).sort((a,b)=>(a.invoice.due||"").localeCompare(b.invoice.due||""));
  const overdue=open.filter(x=>late(x,today));
  const dueThisMonth=open.filter(r=>r.invoice.due?.startsWith(today.slice(0,7)));
  const scheduledThisMonth=sum(active,p=>scheduledInMonth(p,today));
  const controls='<select aria-label="Billing currency" id="bill-currency">'+choices.map(x=>opt(x,x,currency,h)).join("")+'</select>';
  actions.innerHTML=(portal?"":'<select aria-label="Filter by client" id="bill-client"><option value="">All Clients</option>'+
    [...data.clients].sort((a,b)=>a.name.localeCompare(b.name)).map(c=>opt(c.id,c.name,view.client,h)).join("")+'</select>')+
    (choices.length>1?controls:"")+(portal?"":button("+ New Bill","new","","primary"));
  const client=actions.querySelector("#bill-client"),currencyField=actions.querySelector("#bill-currency");
  if(client)client.onchange=()=>{view.client=client.value;view.currency="";render();};
  if(currencyField)currencyField.onchange=()=>{view.currency=currencyField.value;render();};
  const nav='<div class="finance-tabs bill-tabs">'+tabs.map(label=>'<button data-bill="tab" data-key="'+label+'" aria-pressed="'+(tab===label)+'">'+label+'</button>').join("")+'</div>';
  const amounts=rs=>fmt(sum(rs,r=>r.amount));
  const count=active.filter(p=>requested(data,p)).length;
  const online=portal&&ctx.payments;
  const hosted=online?.live||online?.sandbox;
  const canEnroll=p=>hosted?offerAutopay(online,p):eligible(p);
  const setup=p=>online?.plans?.get(p.id);
  const authorized=p=>authorizedNext(p,setup(p),online?.owner);
  const enrolled=p=>["active","pending"].includes(setup(p)?.status);
  const summary='<section class="panel billing-overview"><div class="split"><h2>'+h(portal?"Your Balance":view.client?owner(view.client):"Billing Overview")+'</h2>'+flag(currency)+'</div>'+
    '<div class="billing-numbers">'+stat("Outstanding",amounts(open.filter(payable)))+stat("Past Due",amounts(overdue))+
    stat("Due This Month",fmt(sum(dueThisMonth.filter(payable),r=>r.amount)+scheduledThisMonth))+stat(portal?"Autopay":"Autopay Requests",portal?(hosted&&!online.autopay?"Paused":online?active.filter(authorized).length+" active":"Unavailable"):String(count))+'</div>'+
    (hosted?'<small>'+ (online.sandbox?"Stripe Sandbox · Test payment methods only.":online.manual?"Payments processed by Stripe.":"Online payments are paused.")+'</small>'+autopayPrompt(ctx,active,currency):online?'<small>Stripe sandbox · Test details only. No real money moves.</small>':portal?'<small>Choose Payment options to arrange payment with siteYeti.</small>':'')+'</section>';
  const groups=[];
  const entries=[];
  const row=(search,html)=>{
    const index=entries.push(String(search).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase())-1;
    return '<div class="row ledger-row" data-ledger="'+index+'">'+html+'</div>';
  };
  const group=(title,html,none)=>groups.push('<section class="panel ledger"><h2>'+title+'</h2>'+(html||empty(none))+'</section>');
  const planRow=p=>{
    const req=!online&&requested(data,p);
    const autoLabel=!enrolled(p)?"":setup(p).status==="pending"?"Setup pending":
      !setup(p).owner||setup(p).owner!==online.owner?"Review Autopay Enrollment":
      authorized(p)?(hosted?(online.autopay?"Autopay":"Autopay paused"):"Autopay · Test"):"Autopay inactive";
    const enabled=p.allowAuto&&p.cycle!=="once"&&p.state==="active";
    const pending=due(p,today);
    const controls=portal?(online?(enrolled(p)||canEnroll(p)?button(enrolled(p)?"Manage Autopay":"Set Up Autopay","auto",p.id):""):(req||enabled?button(req?"Manage Request":"Request Autopay","auto",p.id):"")):
      (["active","paused"].includes(p.state)?button("Edit","edit",p.id)+button(p.state==="paused"?"Resume":"Pause",p.state==="paused"?"active":"paused",p.id)+
      (p.state==="active"&&p.cycle!=="once"?button("Skip Next","skipped",p.id):"")+
      (pending?button("Issue","issue",p.id):"")+button("Cancel","canceled",p.id,"danger"):"");
    const dates=(p.next&&["active","paused"].includes(p.state)?"Next due "+dateLabel(p.next):p.last?"Last period "+dateLabel(p.last):"")+(p.end?" · Ends "+dateLabel(p.end):"");
    return row([p.name,p.description,owner(p.clientId),cadence(p),p.state,p.next,req?"autopay requested":""].join(" "),
      '<div><strong>'+h(p.name)+'</strong><small>'+h((portal?"":owner(p.clientId)+" · ")+cadence(p))+'</small><small>'+h(dates)+'</small>'+
      (autoLabel?'<small>'+h([autoLabel,setup(p).label].filter(Boolean).join(" · "))+'</small>':"")+'</div>'+
      '<div><strong>'+(p.discount?'<span class="price-pair"><del>'+fmt(p.cents+p.tax)+'</del> <ins>'+fmt(charge(p))+'</ins></span>':fmt(charge(p)))+'</strong>'+flag(statuses[p.state],p.state==="active"?"paid":"open")+(req?flag("Autopay requested"):"")+'</div><div class="tools">'+controls+'</div>');
  };
  const upcomingRow=plans=>{
    const first=plans[0],bundle=setup(first)?.bundle;
    const automatic=hosted&&online.autopay&&plans.every(p=>authorized(p)&&
      (plans.length===1||bundle&&setup(p).bundle===bundle));
    const label=plans.map(p=>p.name).join(", ");
    const amount=sum(plans,charge);
    return row(label+" "+first.next,'<div><strong>'+dateLabel(first.next)+'</strong><small>'+h(label)+'</small>'+
      (hosted?paymentLabel(automatic,online,plans.length):"")+'</div><strong>'+fmt(amount)+'</strong><div class="tools">'+
      (hosted&&plans.some(p=>eligible(p)||enrolled(p))?button("Manage","tab","Payment Methods"):"")+'</div>');
  };
  const invoiceRow=r=>{
    const i=r.invoice,s=paymentState(r),isLate=late(r,today);
    const members=billServices(r).map(ref=>schedules.find(p=>p.id===ref.id));
    const grace=members.length?Math.min(...members.map(p=>p?.grace??5)):5;
    let mode="";
    if(portal&&hosted&&r.planId&&payable(r)&&!isLate){
      const approvals=members.map(p=>p&&setup(p));
      const automatic=online.autopay&&online.owner&&approvals.every(a=>a?.owner===online.owner)&&
        canCollectAll(r,members,approvals,r.period);
      const legacy=members.length===1&&approvals[0]?.status==="active"&&!approvals[0].accepted;
      mode=legacy?'<small>Review existing autopay in Payment Methods</small>':paymentLabel(automatic,online,members.length);
    }
    const state=s==="action"?"Authentication needed":s==="paid"&&r.stripeRefunded?"Partially refunded":isLate&&s==="open"?"Overdue":statuses[s];
    const label=i.items.map(x=>x.name).join(", ");
    let controls=btn("View","edit",r.id);
    if(r.state==="paid")controls+=btn("Receipt","bill-receipt",r.id);
    const action=checkoutLabel(online,r);
    if(portal&&(action||payable(r)))controls+=btn(action||"Payment Options","bill-review",r.id,"primary");
    if(!portal&&!r.stripeTest&&!r.stripeLive){
      if(outstanding(r))controls+=button("Record Payment","paid",r.id,"primary");
      if(canRecordCash(r))controls+=button("Paid in Cash","cash",r.id,"cash-payment");
      if(payable(r)&&data.clients.some(c=>c.id===r.clientId&&c.active))controls+=button("Copy Billing Link","link",r.id);
      if(!["refunded","void"].includes(s))controls+=button("Manage","manage",r.id);
    }
    return row([i.number,i.client,owner(r.clientId),label,state,r.settlement?.method,i.due].join(" "),
      '<div><strong>'+h(i.number+(portal?"":" · "+i.client))+'</strong><small>'+h(label)+'</small><small>'+
      (r.state==="paid"?timeLabel(r.paidAt)+" · "+h(r.settlement?.method||"External payment"):"Due "+dateLabel(i.due))+'</small>'+
      mode+(isLate&&shift(i.due,grace)<today&&!portal?'<small class="danger">Grace period ended · Review service</small>':"")+'</div>'+
      '<div><strong>'+fmt(r.amount)+'</strong>'+flag(state,isLate||["failed","disputed","lost","returned"].includes(s)?"bad":s==="paid"?"paid":"open")+
      (r.stripeReversed||r.stripeRefunded?'<small>Net '+fmt(r.amount-(r.stripeReversed||0)-(r.stripeRefunded||0))+'</small>':"")+'</div><div class="tools">'+controls+'</div>');
  };
  if(tab==="Overview"){
    group("Open Invoices",open.map(invoiceRow).join(""),"No outstanding payments.");
    const unsigned=rows.filter(r=>r.state==="open"&&!outstanding(r)&&paymentState(r)!=="void");
    if(unsigned.length)group("Awaiting Signatures",unsigned.map(r=>row(r.invoice.number+" "+r.invoice.client,'<div><strong>'+h(r.invoice.number)+'</strong><small>'+h(r.invoice.client)+'</small></div><strong>'+fmt(r.amount)+'</strong><div class="tools">'+btn("Review","edit",r.id)+'</div>')).join(""));
    group("Upcoming Payments",portal?billGroups(active).map(upcomingRow).join(""):active.map(planRow).join(""),"No future payments scheduled.");
  }else if(tab==="Recurring Bills"){
    group("Billing Schedules",schedules.map(planRow).join(""),"Choose New bill to schedule a one-time or recurring invoice.");
  }else if(tab==="Past Due")group("Past Due",overdue.map(invoiceRow).join(""),"No overdue invoices.");
  else if(tab==="Payment Methods"){
    group("Payment Methods","",hosted?(online.autopay?"Autopay starts with the next unissued invoice. Services due together need one shared authorization. To regroup existing services, turn off their autopay and set them up together. Paying early skips autopay.":"Autopay is paused. You can still turn off existing authorizations."):online?"Stripe test mode. Authorize each service separately. Turn off autopay here before the next payment starts.":"Request a follow-up about autopay here. A request does not authorize charges. Continue paying manually.");
    group(online?"Service Autopay":"Autopay Requests",schedules.filter(p=>online?enrolled(p)||canEnroll(p):requested(data,p)||p.state==="active"&&p.allowAuto&&p.cycle!=="once").map(planRow).join(""),"No services eligible for autopay.");
  }else{
    const history=rows.filter(r=>r.state==="paid"||r.settlement).sort((a,b)=>(b.updated?.toMillis()||0)-(a.updated?.toMillis()||0));
    group("Payment History",history.map(invoiceRow).join(""),"No recorded payments yet.");
    const numbers=new Map(rows.map(r=>[r.id,r.invoice.number]));
    if(!portal)group("Activity Log",data.billingLog.filter(x=>scoped(x)&&x.currency===currency).map(x=>{
      const id=numbers.get(x.target)||"Schedule";
      const description=owner(x.clientId)+" · "+id;
      return row([description,x.reference,x.action].join(" "),'<div><strong>'+h(description)+'</strong><small>'+h(timeLabel(x.updated)+" · "+x.reference)+'</small></div><div>'+flag(h(x.action==="open"?"Reopened":statuses[x.action]||x.action))+'</div><div><strong>'+fmt(x.amount)+'</strong>'+(x.fee?'<small>Fee '+fmt(x.fee)+'</small>':"")+'</div>');
    }).join(""),"Billing changes will appear here.");
  }
  const previous=content.querySelector("#bill-query"),focused=previous===document.activeElement,caret=previous?.selectionStart;
  const search='<input id="bill-query" type="search" aria-label="Search billing" placeholder="Search invoices, clients or services" value="'+h(view.queries.get(tab)||"")+'">';
  content.innerHTML='<div class="billing-workspace">'+nav+(tab==="Overview"?summary:"")+search+groups.join("")+'<p id="bill-empty" hidden>No matching records.</p></div>';
  const root=content.firstElementChild;
  const input=root.querySelector("#bill-query");
  input.oninput=()=>{
    view.queries.set(tab,input.value);
    let found=0;
    const match=matchesQuery(input.value);
    for(const el of root.querySelectorAll("[data-ledger]")){
      el.hidden=!match(entries[el.dataset.ledger]);if(!el.hidden)found++;
    }
    for(const section of root.querySelectorAll(".ledger"))section.hidden=!!input.value&&!section.querySelector("[data-ledger]:not([hidden])");
    root.querySelector("#bill-empty").hidden=!input.value||!!found;
  };
  input.oninput();
  if(focused){input.focus({preventScroll:true});input.setSelectionRange(caret,caret);}
  async function click(e){
    const b=e.target.closest("[data-bill]");
    if(!b)return;
    const {bill:action,key:id}=b.dataset;
    if(action==="tab"){view.tab=id;render();return;}
    const plan=schedules.find(p=>p.id===id);
    if(portal){
      if(action==="auto"&&plan){
        if(online)checkout(ctx,plan,true);
        else autoDialog(ctx,plan);
      }
      return;
    }
    const invoice=rows.find(r=>r.id===id);
    b.disabled=true;
    try{
      if(action==="new"||action==="edit")return planEditor({...ctx,money:currency},view,plan);
      if(action==="link"){
        await navigator.clipboard.writeText(location.origin+location.pathname+"#client/"+invoice.clientId+"/billing");
        toast("Client billing link copied. Sign-in required.");
        return;
      }
      if(action==="paid"||action==="cash")return recordPayment(ctx,invoice,action);
      if(action==="manage"){
        const s=paymentState(invoice);
        const options={open:["processing","failed","void"],failed:["processing","open","void"],processing:["failed","open"],paid:["open","disputed","refunded"],disputed:["paid","refunded"]}[s];
        if(!options)return;
        const labels={open:s==="paid"?"Reverse Mistaken Payment":"Return to Unpaid",processing:"Payment Processing",failed:"Report Failure",void:"Waive Balance",paid:"Resolve Dispute",refunded:"Record Full Refund",disputed:"Flag Dispute"};
        const box=form("Manage "+h(invoice.invoice.number),'<label>Action<select name="operation">'+options.map(o=>opt(o,labels[o],"",h)).join("")+'</select></label>',v=>recordPayment(ctx,invoice,v.operation));
        box.querySelector(".primary").textContent="Continue";
        return;
      }
      if(!plan)return;
      if(action==="issue"){await issuePlan(ctx,plan);return;}
      const question={paused:"Pause Future Invoices",active:"Resume Invoicing",skipped:"Skip the "+dateLabel(plan.next)+" invoice",canceled:"Cancel All Future Invoices"};
      if(action==="active"&&plan.next<today&&!confirm("This schedule has missed periods. Issue those bills now? To avoid back billing, cancel and edit the next date first."))return;
      if(question[action]&&confirm(question[action]+" for "+plan.name+"? Already issued invoices will stay unchanged.")){
        await writePlan(ctx,plan,action);toast("Schedule updated");
      }
    }catch(error){toast(error.message);}finally{b.disabled=false;}
  }
  root.onclick=click;
  const add=actions.querySelector('[data-bill="new"]');
  if(add)add.onclick=click;
}
