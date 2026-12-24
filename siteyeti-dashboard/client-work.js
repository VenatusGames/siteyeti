import {collection,deleteField,doc,onSnapshot,runTransaction,serverTimestamp} from "firebase/firestore";
import {frequencies,frequencyLabel} from "./amounts.js";
import {form} from "./clients.js";
import {confirmRemoval} from "./confirm-removal.js";
import {currencies,matching} from "./products.js";
import {freePriceMarkup,paidPriceMarkup} from "./price-markup.js";
import {canCancel,changeServiceStatus,serviceSchedule} from "./service-status.js";
import {cadence,charge} from "./functions/billing-core.js";

// Existing work statuses are independent of the schedule's own pause switch.
const statuses={active:"Active",paused:"Suspended",ended:"Terminated"};
// Classify the saved terms, not today's catalog entry. Keeping the original
// document ID and kind preserves existing task links across frequency edits.
const tabFor=item=>item.billing==="once"?"purchases":"services";
const isPurchase=item=>tabFor(item)==="purchases";
const itemStatus=item=>isPurchase(item)?(item.status==="active"?"Recorded":"Archived"):statuses[item.status];
const dateLabel=iso=>new Date(iso+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
const option=(value,label,current,h)=>'<option value="'+h(value)+'" '+(value===current?"selected":"")+'>'+h(label)+'</option>';
const stamp=(uid,revision=0)=>({by:uid,updated:serverTimestamp(),revision:revision+1});

// Keep the client's agreed terms independent of later catalog edits.
export function serviceFromProduct(p,started){
  return {kind:"service",productId:p.id,name:p.name,details:p.description||"",status:"active",started,
    rate:p.free?p.originalCents||0:p.cents,units:p.units,currency:p.currency,free:p.free,billing:p.billing};
}
const amount=s=>s.paidCents??Math.round(s.rate*s.units/1000);
export function profileItems(items,tab){
  const rows=items.filter(item=>tabFor(item)===tab);
  if(tab==="purchases")rows.sort((a,b)=>b.started.localeCompare(a.started));
  const current=s=>s.status==="active"||(tab==="services"&&s.status==="paused");
  const active=rows.filter(current);
  const past=rows.filter(s=>!current(s));
  return {active,past,totals:itemTotals(active)};
}
function itemTotals(items){
  const totals=new Map();
  for(const s of items){
    if(s.free)continue;
    const key=s.currency+"/"+s.billing;
    const entry=totals.get(key)||{currency:s.currency,billing:s.billing,cents:0};
    entry.cents+=amount(s);
    totals.set(key,entry);
  }
  return [...totals.values()].sort((a,b)=>a.currency.localeCompare(b.currency)||
    frequencies.findIndex(f=>f.key===a.billing)-frequencies.findIndex(f=>f.key===b.billing));
}
function servicePrice({price},s){
  const money=n=>s.currency+" "+price(n,s.currency);
  if(s.invoiceId){
    if(s.free)return '<span class="free-price">Free</span>';
    return paidPriceMarkup(money,s.paidCents,Math.round(s.rate*s.units/1000));
  }
  return s.free?freePriceMarkup(money,amount(s)):money(amount(s));
}

async function save({db,uid,work},old,values){
  const ref=old?doc(work,old.id):doc(work);
  await runTransaction(db,async tx=>{
    if(old&&(await tx.get(ref)).data()?.revision!==old.revision)
      throw Error("Another admin changed this record. Reopen it before saving.");
    if(!values)tx.delete(ref);
    else if(old)tx.update(ref,{...values,...stamp(uid,old.revision)});
    else tx.set(ref,{...values,...stamp(uid)});
  });
}

async function importSelection({db,work,uid,today},products){
  const day=today();
  await runTransaction(db,async tx=>{
    // One stable record per product per client prevents duplicate imports.
    const refs=products.map(p=>doc(work,"product_"+p.id));
    const existing=await Promise.all(refs.map(ref=>tx.get(ref)));
    if(existing.some(s=>s.exists()))throw Error("A selected product is already on this profile. Reopen the list to refresh it.");
    const latest=await Promise.all(products.map(p=>tx.get(doc(db,"products",p.id))));
    if(latest.some((snap,i)=>snap.data()?.revision!==products[i].revision))
      throw Error("A product changed. Reopen the list to review the latest prices.");
    products.forEach((p,i)=>tx.set(refs[i],{...serviceFromProduct(p,day),...stamp(uid)}));
  });
}

function importProducts(ctx,items){
  const {escapeText:h,data,client,toast}=ctx;
  const products=data.products;
  const previous=new Map(items.filter(s=>s.productId).map(s=>[s.productId,itemStatus(s)]));
  const chosen=new Set();
  const box=form("Import Products",
    '<p>For <strong>'+h(client.name)+'</strong>, recurring items go to Services and one-time items go to Purchases. No invoices or charges will be created.</p>'+
    '<input class="product-search" type="search" placeholder="Search products…" aria-label="Search products">'+
    '<div class="product-list"></div>',async()=>{
      const selected=products.filter(p=>chosen.has(p.id));
      if(!selected.length)throw Error("Select a product to import.");
      await importSelection(ctx,selected);
      const purchases=selected.filter(isPurchase).length,services=selected.length-purchases;
      if(!services||!purchases)ctx.showTab(tabFor(selected[0]));
      toast("Added "+[services&&services+" service"+(services===1?"":"s"),purchases&&purchases+" purchase"+(purchases===1?"":"s")].filter(Boolean).join(" and "));
    });
  box.classList.add("work-import");
  const search=box.querySelector(".product-search"),list=box.querySelector(".product-list"),submit=box.querySelector(".primary");
  function count(){
    submit.disabled=!chosen.size;
    submit.textContent=chosen.size?"Import Selected ("+chosen.size+")":"Import Selected";
  }
  search.oninput=()=>{
    list.innerHTML=matching(products,search.value).map(p=>{
      const status=previous.get(p.id);
      return '<label class="row"><input type="checkbox" value="'+h(p.id)+'" '+(status?"disabled":chosen.has(p.id)?"checked":"")+'>'+
        '<span class="product-copy"><strong>'+h(p.name)+'</strong><small>'+frequencyLabel(p.billing)+' · Qty '+p.units/1000+'</small></span>'+
        (status?'<span class="tag">'+status+'</span>':'<strong class="product-price">'+servicePrice(ctx,serviceFromProduct(p,ctx.today()))+'</strong>')+'</label>';
    }).join("")||'<p>'+(products.length?"No matching products.":"Add a product in Products first, or add a custom item to this profile.")+'</p>';
  };
  list.onchange=e=>{
    if(e.target.checked)chosen.add(e.target.value);
    else chosen.delete(e.target.value);
    count();
  };
  search.oninput();
  count();
}

function editWork(ctx,old,kind,items){
  const {escapeText:h,client,today,toast}=ctx;
  const priced=kind!=="responsibility";
  const item=old||{currency:ctx.money,billing:kind==="purchase"?"once":"monthly",units:1000,status:"active",started:today()};
  const noun=priced?(isPurchase(item)?"purchase":"service"):"responsibility";
  const options=items.map(s=>option(s.id,s.name+(isPurchase(s)?" · Purchase":"")+(s.status==="active"?"":" ("+itemStatus(s)+")"),item.serviceId,h)).join("");
  const extra=item.invoiceId?`
    <p>Invoice ${h(item.invoiceNumber)} · ${frequencyLabel(item.billing)} · Qty ${item.units/1000} · Paid ${servicePrice(ctx,item)}</p>
    <label>Status<select name="status"></select></label>`:priced?`
    <div class="expense-fields">
      <label>Unit Price<input type="number" name="rate" step="0.01" min="0" max="99999999.99" placeholder="0.00" value="${item.rate?(item.rate/100).toFixed(2):""}"></label>
      <label>Quantity<input name="qty" type="number" required step="0.001" min="0.001" max="99999" value="${item.units/1000}"></label>
      <label>Currency<select name="currency">${currencies.map(c=>option(c,c,item.currency,h)).join("")}</select></label>
      <label>Frequency<select name="billing">${frequencies.map(f=>option(f.key,f.label,item.billing,h)).join("")}</select></label>
      <label><span class="work-date"></span><input type="date" name="started" required min="1900-01-01" max="9999-12-31" value="${h(item.started)}"></label>
      <label>Status<select name="status"></select></label>
    </div>
    <label class="inline"><input type="checkbox" name="free" ${item.free?"checked":""}> Free for this client</label>`:`
    <label>Related Service or Purchase<select name="serviceId"><option value="">General Responsibility</option>${options}</select></label>
    <div class="expense-fields">
      <label>Owner (optional)<input name="owner" maxlength="120" value="${h(item.owner)}" placeholder="Team Member"></label>
      <label>Due Date (optional)<input type="date" name="due" min="1900-01-01" max="9999-12-31" value="${h(item.due)}"></label>
    </div>`;
  const box=form((old?"Edit ":"Add ")+noun[0].toUpperCase()+noun.slice(1),
    '<p>'+h(client.name)+' · Admins only</p>'+
    '<label>'+(priced?"Item Name":"Responsibility")+'<input name="name" required maxlength="160" value="'+h(item.name)+'" placeholder="'+(priced?(isPurchase(item)?"Logo design":"Managed hosting"):"Review monthly backups")+'"></label>'+
    extra+'<label>Details (optional)<textarea rows="3" name="details" maxlength="4000">'+h(item.details)+'</textarea></label>'+
    (priced?'<small class="work-destination"></small>':""),async v=>{
      const record={kind:priced?"service":"responsibility",name:v.name.trim(),details:v.details.trim()};
      if(!record.name)throw Error("Enter a name.");
      if(item.invoiceId){
        if(isPurchase(item))record.status=v.status;
      }else if(priced){
        const rate=Math.round(Number(v.rate)*100);
        if(!v.free&&rate<=0)throw Error("Enter a positive unit price or mark the item free.");
        Object.assign(record,{productId:old?.productId||"",currency:v.currency,rate,units:Math.round(Number(v.qty)*1000),
          free:!!v.free,billing:v.billing,status:v.billing==="once"?v.status:old&&!isPurchase(old)?old.status:"active",started:v.started});
        if(v.billing!=="once"&&old?.fulfilled!==undefined)record.fulfilled=deleteField();
      }else Object.assign(record,{serviceId:v.serviceId,owner:v.owner.trim(),due:v.due,done:old?.done||false});
      await save(ctx,old,record);
      const saved=item.invoiceId?item:record;
      if(priced)ctx.showTab(tabFor(saved));
      toast(priced?(isPurchase(saved)?"Purchase saved":"Service saved"):"Responsibility saved");
    });
  box.classList.add("work-dialog");
  if(priced){
    const frequency=box.querySelector("[name=billing]"),status=box.querySelector("[name=status]");
    const updateFields=()=>{
      const once=(frequency?.value??item.billing)==="once";
      status.closest("label").hidden=!once;
      status.disabled=!once;
      const selected=status.value||item.status;
      const choices=once?{active:"Recorded",[item.status==="paused"?"paused":"ended"]:"Archived"}:statuses;
      status.innerHTML=Object.entries(choices).map(([k,v])=>option(k,v,selected,h)).join("");
      if(once&&selected!=="active")status.selectedIndex=1;
      if(item.invoiceId){
        box.querySelector(".work-destination").textContent="Quantity, price and frequency come from the paid invoice.";
        return;
      }
      box.querySelector("h2").textContent=(old?"Edit ":"Add ")+(once?"Purchase":"Service");
      box.querySelector(".work-date").textContent=once?"Purchase Date":"Start Date";
      box.querySelector(".work-destination").textContent="Saves to "+(once?"Purchases":"Services")+". No invoice or payment will be created.";
    };
    if(frequency)frequency.onchange=updateFields;
    updateFields();
  }
  if(!old)return;
  const remove=document.createElement("button");
  remove.type="button";
  remove.className="link danger";
  remove.textContent="Delete";
  box.querySelector("footer").prepend(remove);
  remove.onclick=async()=>{
    if(!await confirmRemoval(noun,old.name,"This removes it from "+client.name+" for all admins."+(priced?" Linked responsibilities, products and invoices will remain.":"")+
      (noun==="service"?" Deleting a record does not stop billing. Use Terminate to stop future bills.":"")))return;
    const submit=box.querySelector(".primary");
    submit.disabled=remove.disabled=true;
    try{await save(ctx,old,null);box.close();toast("Removed from client profile");}
    catch(err){box.querySelector("[role=alert]").textContent=err.message;}
    finally{submit.disabled=remove.disabled=false;}
  };
}

function statusDialog(ctx,item,status,plan,available){
  const {client,price,escapeText:h,toast}=ctx;
  const ending=status==="ended";
  const action=ending?"Terminate":status==="paused"?"Suspend":"Resume";
  const label=p=>p.name+" · "+p.currency+" "+price(charge(p),p.currency)+" · "+cadence(p)+" · "+dateLabel(p.next)+(p.state==="paused"?" (billing paused)":"");
  const choices=ending&&!item.invoiceId?available:[];
  const message=ending?
    (canCancel(plan)?"Future invoices for this schedule will stop.":"There is no linked schedule to cancel.")+
    " Existing balances remain due. Payments in progress are unaffected. Issued invoices that include this service may require manual payment.":
    (plan?.state==="active"?"Billing will continue on the existing schedule, including any authorized autopay.":
    plan?"This billing schedule is already inactive. Changing service status will not restart billing.":"No schedule is linked. Separate billing schedules will continue unchanged.");
  const box=form(action+" Service",
    '<p>'+h(client.name)+' · <strong>'+h(item.name)+'</strong></p>'+
    (canCancel(plan)?'<p>Billing schedule · '+h(label(plan))+'</p>':"")+
    '<p>'+message+'</p>'+
    (choices.length?'<label>Separate billing schedule to cancel<select name="manual" required><option value="">Choose a schedule or confirm none</option>'+
      '<option value="-">None · Only mark this service terminated</option>'+
      choices.map(p=>option(p.id,label(p)+" · "+p.id,"",h)).join("")+'</select></label>':"")+
    '<small>This records the service status. It does not disable hosting, change portal access or send notice to the client.</small>',
    async values=>{
      const manual=choices.find(p=>p.id===values.manual);
      if(choices.length&&!manual&&values.manual!=="-")throw Error("Review which schedule to cancel.");
      await changeServiceStatus(ctx,item,status,plan,manual);
      toast(ending&&(canCancel(plan)||manual)?"Service terminated and future billing canceled":status==="active"?"Service resumed":"Service "+statuses[status].toLowerCase());
    });
  box.querySelector(".primary").textContent=action+" Service";
  if(ending)box.querySelector(".primary").classList.add("terminate-service");
}

export function mountClientWork(context,client,panel){
  const work=collection(context.db,"clients",client.id,"work");
  const ctx={...context,work,client,showTab};
  const {escapeText:h,price,today,toast}=ctx;
  let items=[],tasks=[],tab="services";
  let links=new Map(),loaded=false;
  function readLinks(){
    const result=new Map();
    for(const s of items){
      if(isPurchase(s))continue;
      try{result.set(s.id,serviceSchedule(ctx.data,client.id,s));}
      catch{result.set(s.id,undefined);}
    }
    return result;
  }
  function refresh(){
    if(!loaded)return;
    const latest=readLinks();
    if([...latest].some(([id,p])=>p!==links.get(id)))draw();
  }
  function showTab(next){
    tab=next;
    draw();
  }
  const button=(action,text,style="")=>'<button data-work="'+action+'" class="'+style+'">'+text+'</button>';
  const heading=(name,controls)=>'<div class="split"><h2>'+name+'</h2><div class="tools">'+controls+'</div></div>';
  panel.innerHTML='<p>Loading services, purchases and responsibilities…</p>';
  function draw(){
    links=readLinks();
    const purchases=tab==="purchases";
    const {active,past,totals}=profileItems(items,tab);
    const stillBilled=s=>!purchases&&s.status==="ended"&&canCancel(links.get(s.id));
    const visible=[...active,...past.filter(stillBilled)];
    const open=tasks.filter(t=>!t.done);
    const names=new Map(items.map(s=>[s.id,s.name+(isPurchase(s)?" (purchase)":"")]));
    const summary=totals.map(g=>'<span><small>'+(purchases?"Purchase Total":frequencyLabel(g.billing))+'</small> <b>'+g.currency+" "+price(g.cents,g.currency)+'</b></span>').join("");
    const edit=button("edit","Edit","link");
    const badge=s=>purchases&&s.status==="active"?
      `<select class="tag fulfillment ${s.fulfilled?"paid":"open"}" aria-label="Fulfillment for ${h(s.name)}">
        <option value="ongoing">Ongoing</option><option value="fulfilled" ${s.fulfilled?"selected":""}>Fulfilled</option>
      </select>`:'<span class="tag '+(s.status==="active"?"paid":s.status==="paused"?"service-suspended":"bad")+'">'+itemStatus(s)+'</span>';
    const billingInfo=s=>{
      const plan=links.get(s.id);
      if(plan===undefined)return '<small class="danger">Check the invoice and schedule in Billing before changing status.</small>';
      if(!plan)return '<small>No linked billing schedule</small>';
      if(plan.state==="paused")return '<small>Billing paused separately</small>';
      if(plan.state!=="active")return '<small>Future billing stopped</small>';
      return '<small class="'+(stillBilled(s)?"danger":"")+'">'+(stillBilled(s)?"Billing still active":s.status==="paused"?"Billing continues":"Next bill")+
        ' · '+dateLabel(plan.next)+' · '+h(plan.currency+" "+price(charge(plan),plan.currency))+'</small>';
    };
    const controls=s=>{
      if(purchases||links.get(s.id)===undefined)return edit;
      const state=s.status==="ended"?"":s.status==="paused"?button("resume","Resume"):button("suspend","Suspend");
      const terminate=(state||stillBilled(s))?button("terminate",state?"Terminate":"Stop Billing","link danger"):"";
      return '<div class="tools service-actions">'+edit+state+terminate+'</div>';
    };
    const itemRow=s=>`<div class="row work-row" data-record="${h(s.id)}">
      <div class="work-copy"><strong>${h(s.name)}</strong> ${badge(s)}
      <small>${frequencyLabel(s.billing)} · Qty ${s.units/1000} · ${s.invoiceId?"Paid":purchases?"Purchased":"Since"} ${dateLabel(s.started)}${s.invoiceId?" · Invoice "+h(s.invoiceNumber):""}</small>
      ${purchases?"":billingInfo(s)}${s.details?"<p>"+h(s.details)+"</p>":""}</div><strong class="work-price">${servicePrice(ctx,s)}</strong>${controls(s)}</div>`;
    const taskRow=t=>{
      const meta=[t.serviceId?names.get(t.serviceId)||"Removed item":"",t.owner].filter(Boolean);
      return `<div class="row work-row" data-record="${h(t.id)}">
        <input type="checkbox" data-work="complete" aria-label="${t.done?"Reopen":"Complete"} ${h(t.name)}" ${t.done?"checked":""}>
        <div class="work-copy"><strong>${h(t.name)}</strong>${meta.length?"<small>"+h(meta.join(" · "))+"</small>":""}
        ${t.details?"<p>"+h(t.details)+"</p>":""}</div>
        ${t.due?'<span class="tag '+(!t.done&&t.due<today()?"bad":"")+'">Due '+dateLabel(t.due)+'</span>':""}${edit}</div>`;
    };
    const archive=(type,label,rows,render)=>rows.length?'<details data-history="'+type+'" '+(panel.querySelector('[data-history="'+type+'"][open]')?"open":"")+'><summary>'+label+' ('+rows.length+')</summary>'+rows.map(render).join("")+'</details>':"";
    const tabs='<div class="finance-tabs" role="group" aria-label="Client Products">'+
      '<button data-work="services" aria-pressed="'+!purchases+'">Services</button>'+
      '<button data-work="purchases" aria-pressed="'+purchases+'">Purchases</button></div>';
    const add=purchases?button("purchase","+ Add Purchase","primary"):button("service","+ Add Service","primary");
    panel.innerHTML='<div class="split">'+tabs+'<div class="tools">'+button("import","Import Products")+add+'</div></div>'+
      (summary?'<div class="work-totals" aria-label="'+(purchases?"Purchase Totals":"Active and Suspended Service Totals")+'">'+summary+'</div>':"")+
      (visible.map(itemRow).join("")||(purchases?"<p>No purchases yet. Import a one-time product or add a purchase.</p>":"<p>No current services. Import a recurring product or add a service.</p>"))+
      archive(tab,purchases?"Archived Purchases":"Terminated Services",past.filter(s=>!stillBilled(s)),itemRow)+
      '<div class="work-tasks">'+heading("Responsibilities",button("responsibility","+ Add Responsibility"))+
      (open.map(taskRow).join("")||"<p>No open responsibilities.</p>")+
      archive("done","Completed",tasks.filter(t=>t.done),taskRow)+'</div>';
  }
  panel.onchange=async e=>{
    const control=e.target;
    if(!control.matches(".fulfillment"))return;
    const item=items.find(s=>s.id===control.closest("[data-record]").dataset.record);
    if(!item||!isPurchase(item))return;
    control.disabled=true;
    try{await save(ctx,item,{fulfilled:control.value==="fulfilled"});}
    catch(err){toast(err.message);draw();}
  };
  panel.onclick=async e=>{
    const control=e.target.closest("[data-work]");
    if(!control)return;
    const action=control.dataset.work;
    if(action==="services"||action==="purchases"){
      showTab(action);
      panel.querySelector('[data-work="'+action+'"]').focus({preventScroll:true});
      return;
    }
    if(action==="import")return importProducts(ctx,items);
    if(action==="service"||action==="purchase"||action==="responsibility")return editWork(ctx,null,action,items);
    const id=control.closest("[data-record]").dataset.record;
    const old=[...items,...tasks].find(x=>x.id===id);
    if(!old)return;
    if(action==="edit")return editWork(ctx,old,old.kind,items);
    if(["suspend","resume","terminate"].includes(action)){
      const plan=links.get(id);
      if(plan===undefined)return;
      const assigned=new Set([...links.values()].map(p=>p?.id));
      const available=ctx.data.billPlans.filter(p=>p.clientId===client.id&&!p.source&&p.cycle!=="once"&&canCancel(p)&&!assigned.has(p.id));
      return statusDialog(ctx,old,{suspend:"paused",resume:"active",terminate:"ended"}[action],plan,available);
    }
    control.disabled=true;
    try{await save(ctx,old,{done:control.checked});}
    catch(err){toast(err.message);draw();}
  };
  const stop=onSnapshot(work,snap=>{
    loaded=true;
    const records=snap.docs.map(d=>({...d.data(),id:d.id}));
    items=records.filter(r=>r.kind==="service").sort((a,b)=>a.name.localeCompare(b.name));
    tasks=records.filter(r=>r.kind==="responsibility").sort((a,b)=>Number(!a.due)-Number(!b.due)||a.due.localeCompare(b.due)||a.name.localeCompare(b.name));
    draw();
  },()=>{panel.textContent="Couldn’t load services, purchases and responsibilities. Reopen the profile to retry.";});
  return {stop,refresh};
}
