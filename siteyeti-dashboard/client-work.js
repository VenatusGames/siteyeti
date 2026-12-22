import {collection,doc,onSnapshot,runTransaction,serverTimestamp} from "firebase/firestore";
import {frequencies,frequencyLabel} from "./amounts.js";
import {form} from "./clients.js";
import {confirmRemoval} from "./confirm-removal.js";
import {currencies,matching} from "./products.js";
import {freePriceMarkup} from "./price-markup.js";

const statuses={active:"Active",paused:"Paused",ended:"Ended"};
const dateLabel=iso=>new Date(iso+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
const option=(value,label,current,h)=>'<option value="'+h(value)+'" '+(value===current?"selected":"")+'>'+h(label)+'</option>';
const stamp=(uid,revision=0)=>({by:uid,updated:serverTimestamp(),revision:revision+1});

// Keep the client's agreed terms independent of later catalog edits.
export function serviceFromProduct(p,started){
  return {kind:"service",productId:p.id,name:p.name,details:p.description||"",status:"active",started,
    rate:p.free?p.originalCents||0:p.cents,units:p.units,currency:p.currency,free:p.free,billing:p.billing};
}
const amount=s=>Math.round(s.rate*s.units/1000);
export function activeServiceTotals(services){
  const totals=new Map();
  for(const s of services){
    if(s.status!=="active"||s.free)continue;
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

async function activate({db,work,uid,today},products){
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

function importProducts(ctx,services){
  const {escapeText:h,data,client,toast}=ctx;
  const products=data.products;
  const previous=new Map(services.filter(s=>s.productId).map(s=>[s.productId,s.status]));
  const chosen=new Set();
  const box=form("Import products",
    '<p>Activate services for <strong>'+h(client.name)+'</strong>. You can edit their prices here later. This won’t issue an invoice or charge the client.</p>'+
    '<input class="product-search" type="search" placeholder="Search products…" aria-label="Search products">'+
    '<div class="product-list"></div>',async()=>{
      const selected=products.filter(p=>chosen.has(p.id));
      if(!selected.length)throw Error("Select a product to activate.");
      await activate(ctx,selected);
      toast(selected.length===1?"Service activated":selected.length+" services activated");
    });
  box.classList.add("work-import");
  const search=box.querySelector(".product-search"),list=box.querySelector(".product-list"),submit=box.querySelector(".primary");
  function count(){
    submit.disabled=!chosen.size;
    submit.textContent=chosen.size?"Activate selected ("+chosen.size+")":"Activate selected";
  }
  search.oninput=()=>{
    list.innerHTML=matching(products,search.value).map(p=>{
      const status=previous.get(p.id);
      return '<label class="row"><input type="checkbox" value="'+h(p.id)+'" '+(status?"disabled":chosen.has(p.id)?"checked":"")+'>'+
        '<span class="product-copy"><strong>'+h(p.name)+'</strong><small>'+frequencyLabel(p.billing)+' · Qty '+p.units/1000+'</small></span>'+
        (status?'<span class="tag">'+statuses[status]+'</span>':'<strong class="product-price">'+servicePrice(ctx,serviceFromProduct(p,ctx.today()))+'</strong>')+'</label>';
    }).join("")||'<p>'+(products.length?"No matching products.":"Add a product in Products first, or add a custom service to this profile.")+'</p>';
  };
  list.onchange=e=>{
    if(e.target.checked)chosen.add(e.target.value);
    else chosen.delete(e.target.value);
    count();
  };
  search.oninput();
  count();
}

function editWork(ctx,old,kind,services){
  const {escapeText:h,client,today,toast}=ctx;
  const service=kind==="service";
  const item=old||{currency:ctx.money,billing:"monthly",units:1000,status:"active",started:today()};
  const noun=service?"service":"responsibility";
  const options=services.map(s=>option(s.id,s.name+(s.status==="active"?"":" ("+statuses[s.status]+")"),item.serviceId,h)).join("");
  const extra=service?`
    <div class="expense-fields">
      <label>Unit price<input type="number" name="rate" step="0.01" min="0" max="99999999.99" placeholder="0.00" value="${item.rate?(item.rate/100).toFixed(2):""}"></label>
      <label>Quantity<input name="qty" type="number" required step="0.001" min="0.001" max="99999" value="${item.units/1000}"></label>
      <label>Currency<select name="currency">${currencies.map(c=>option(c,c,item.currency,h)).join("")}</select></label>
      <label>Frequency<select name="billing">${frequencies.map(f=>option(f.key,f.label,item.billing,h)).join("")}</select></label>
      <label>Start date<input type="date" name="started" required min="1900-01-01" max="9999-12-31" value="${h(item.started)}"></label>
      <label>Status<select name="status">${Object.entries(statuses).map(([k,v])=>option(k,v,item.status,h)).join("")}</select></label>
    </div>
    <label class="inline"><input type="checkbox" name="free" ${item.free?"checked":""}> Free for this client</label>`:`
    <label>Related service<select name="serviceId"><option value="">General responsibility</option>${options}</select></label>
    <div class="expense-fields">
      <label>Owner (optional)<input name="owner" maxlength="120" value="${h(item.owner)}" placeholder="Team member"></label>
      <label>Due date (optional)<input type="date" name="due" min="1900-01-01" max="9999-12-31" value="${h(item.due)}"></label>
    </div>`;
  const box=form((old?"Edit ":"Add ")+noun,
    '<p>'+h(client.name)+' · Admins only</p>'+
    '<label>'+(service?"Service":"Responsibility")+'<input name="name" required maxlength="160" value="'+h(item.name)+'" placeholder="'+(service?"Managed hosting":"Review monthly backups")+'"></label>'+
    extra+'<label>Details (optional)<textarea rows="3" name="details" maxlength="4000">'+h(item.details)+'</textarea></label>'+
    (service?'<small>These terms apply to this client only. No invoice or payment will be created.</small>':""),async v=>{
      const record={kind,name:v.name.trim(),details:v.details.trim()};
      if(!record.name)throw Error("Enter a name.");
      if(service){
        const rate=Math.round(Number(v.rate)*100);
        if(!v.free&&rate<=0)throw Error("Enter a positive unit price or mark the service free.");
        Object.assign(record,{productId:old?.productId||"",currency:v.currency,rate,units:Math.round(Number(v.qty)*1000),
          free:!!v.free,billing:v.billing,status:v.status,started:v.started});
      }else Object.assign(record,{serviceId:v.serviceId,owner:v.owner.trim(),due:v.due,done:old?.done||false});
      await save(ctx,old,record);
      toast(service?"Service saved":"Responsibility saved");
    });
  box.classList.add("work-dialog");
  if(!old)return;
  const remove=document.createElement("button");
  remove.type="button";
  remove.className="link danger";
  remove.textContent="Delete";
  box.querySelector("footer").prepend(remove);
  remove.onclick=async()=>{
    if(!await confirmRemoval(noun,old.name,"This removes it from "+client.name+" for all admins."+(service?" Linked responsibilities, products and invoices will remain.":"")))return;
    const submit=box.querySelector(".primary");
    submit.disabled=remove.disabled=true;
    try{await save(ctx,old,null);box.close();toast("Removed from client profile");}
    catch(err){box.querySelector("[role=alert]").textContent=err.message;}
    finally{submit.disabled=remove.disabled=false;}
  };
}

export function mountClientWork(context,client,panel){
  const work=collection(context.db,"clients",client.id,"work");
  const ctx={...context,work,client};
  const {escapeText:h,price,today,toast}=ctx;
  let services=[],tasks=[];
  const button=(action,text,style="")=>'<button data-work="'+action+'" class="'+style+'">'+text+'</button>';
  const heading=(name,controls)=>'<div class="split"><h2>'+name+'</h2><div class="tools">'+controls+'</div></div>';
  panel.innerHTML='<p>Loading services and responsibilities…</p>';
  function draw(){
    const active=services.filter(s=>s.status==="active"),open=tasks.filter(t=>!t.done);
    const names=new Map(services.map(s=>[s.id,s.name]));
    const totals=activeServiceTotals(active).map(g=>'<span><small>'+frequencyLabel(g.billing)+'</small> <b>'+g.currency+" "+price(g.cents,g.currency)+'</b></span>').join("");
    const edit=button("edit","Edit","link");
    const serviceRow=s=>`<div class="row work-row" data-record="${h(s.id)}">
      <div class="work-copy"><strong>${h(s.name)}</strong> <span class="tag ${s.status==="active"?"paid":""}">${statuses[s.status]}</span>
      <small>${frequencyLabel(s.billing)} · Qty ${s.units/1000} · Since ${dateLabel(s.started)}</small>
      ${s.details?"<p>"+h(s.details)+"</p>":""}</div><strong class="work-price">${servicePrice(ctx,s)}</strong>${edit}</div>`;
    const taskRow=t=>{
      const meta=[t.serviceId?names.get(t.serviceId)||"Removed service":"",t.owner].filter(Boolean);
      return `<div class="row work-row" data-record="${h(t.id)}">
        <input type="checkbox" data-work="complete" aria-label="${t.done?"Reopen":"Complete"} ${h(t.name)}" ${t.done?"checked":""}>
        <div class="work-copy"><strong>${h(t.name)}</strong>${meta.length?"<small>"+h(meta.join(" · "))+"</small>":""}
        ${t.details?"<p>"+h(t.details)+"</p>":""}</div>
        ${t.due?'<span class="tag '+(!t.done&&t.due<today()?"bad":"")+'">Due '+dateLabel(t.due)+'</span>':""}${edit}</div>`;
    };
    const archive=(type,label,rows,render)=>rows.length?'<details data-history="'+type+'" '+(panel.querySelector('[data-history="'+type+'"][open]')?"open":"")+'><summary>'+label+' ('+rows.length+')</summary>'+rows.map(render).join("")+'</details>':"";
    panel.innerHTML=heading("Services",button("import","Import products")+button("service","+ Add service","primary"))+
      (totals?'<div class="work-totals" aria-label="Active service totals">'+totals+'</div>':"")+
      (active.map(serviceRow).join("")||"<p>No active services. Import a product or add a custom service.</p>")+
      archive("past","Paused and ended",services.filter(s=>s.status!=="active"),serviceRow)+
      '<div class="work-tasks">'+heading("Responsibilities",button("responsibility","+ Add responsibility"))+
      (open.map(taskRow).join("")||"<p>No open responsibilities.</p>")+
      archive("done","Completed",tasks.filter(t=>t.done),taskRow)+'</div>';
  }
  panel.onclick=async e=>{
    const control=e.target.closest("[data-work]");
    if(!control)return;
    const action=control.dataset.work;
    if(action==="import")return importProducts(ctx,services);
    if(action==="service"||action==="responsibility")return editWork(ctx,null,action,services);
    const id=control.closest("[data-record]").dataset.record;
    const old=[...services,...tasks].find(x=>x.id===id);
    if(!old)return;
    if(action==="edit")return editWork(ctx,old,old.kind,services);
    control.disabled=true;
    try{await save(ctx,old,{done:control.checked});}
    catch(err){toast(err.message);draw();}
  };
  return onSnapshot(work,snap=>{
    const records=snap.docs.map(d=>({...d.data(),id:d.id}));
    services=records.filter(r=>r.kind==="service").sort((a,b)=>a.name.localeCompare(b.name));
    tasks=records.filter(r=>r.kind==="responsibility").sort((a,b)=>Number(!a.due)-Number(!b.due)||a.due.localeCompare(b.due)||a.name.localeCompare(b.name));
    draw();
  },()=>{panel.textContent="Couldn’t load services and responsibilities. Reopen the profile to retry.";});
}
