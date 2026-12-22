import {form} from "./clients.js";
import {nextCharge} from "./expenses.js";

const cycles={weekly:"Weekly",monthly:"Monthly",quarterly:"Quarterly",semiannual:"Every 6 months",annual:"Annually"};
const dateLabel=date=>new Date(date+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
const option=(value,label,selected,h)=>'<option value="'+h(value)+'" '+(value===selected?"selected":"")+'>'+h(label)+'</option>';

// UI only. Discard drafts on refresh or sign-out. Never load admin drafts into a client session.
export function billingPreview(){
  return {bills:[],client:"",preview:false,example:false};
}

export function visibleBills(view,portal,today){
  if(portal){
    if(!view.example)return [];
    return [{name:"Website hosting",description:"Managed hosting and daily backups",currency:"USD",cents:4900,
      cycle:"monthly",date:today,paused:false}];
  }
  return view.bills.filter(b=>!view.client||b.client===view.client)
    .sort((a,b)=>Number(a.paused)-Number(b.paused)||a.date.localeCompare(b.date));
}

function editBill(ctx,view,clients,original,draw){
  const {escapeText:h,data,currencies,money,today}=ctx;
  const b=original||{client:view.client,cycle:"monthly",currency:money,date:today()};
  const products=data.products.filter(p=>!p.free&&p.cents>0&&cycles[p.billing]);
  const box=form(original?"Edit recurring bill":"New recurring bill",
    '<label>Client<select name="client" required><option value="">Choose a client</option>'+
      clients.map(c=>option(c.id,c.name,b.client,h)).join("")+'</select></label>'+
    (products.length?'<label>Start from a product<select name="product"><option value="">Custom service</option>'+
      products.map(p=>option(p.id,p.name+" · "+cycles[p.billing],null,h)).join("")+'</select></label>':"")+
    '<label>Service<input name="service" required maxlength="150" placeholder="Website hosting" value="'+h(b.name)+'"></label>'+
    '<label>Description (optional)<textarea name="description" rows="2" maxlength="2000" placeholder="What’s included each billing period?">'+h(b.description)+'</textarea></label>'+
    '<div class="expense-fields"><label>Amount per bill<input name="amount" type="number" required inputmode="decimal" min="0.01" max="99999999.99" step="0.01" placeholder="0.00" value="'+(b.cents?(b.cents/100).toFixed(2):"")+'"></label>'+
    '<label>Currency<select name="currency">'+currencies.map(c=>option(c,c,b.currency,h)).join("")+'</select></label>'+
    '<label>Frequency<select name="cycle">'+Object.entries(cycles).map(([key,label])=>option(key,label,b.cycle,h)).join("")+'</select></label>'+
    '<label>First due date<input name="date" type="date" min="1900-01-01" max="9999-12-31" required value="'+h(b.date)+'"></label></div>'+
    '<p class="billing-hint">This preview clears on refresh. Clients won’t receive a bill.</p>',async fields=>{
      if(!fields.service.trim())throw Error("Enter a service name.");
      const bill={client:fields.client,name:fields.service.trim(),description:fields.description.trim(),
        currency:fields.currency,cents:Math.round(Number(fields.amount)*100),cycle:fields.cycle,date:fields.date,paused:!!b.paused};
      if(original)Object.assign(original,bill);
      else view.bills.push(bill);
      if(view.client)view.client=bill.client;
      draw();
    });
  box.classList.add("billing-dialog");
  box.querySelector(".primary").textContent=original?"Update preview":"Add to preview";
  const fields=box.querySelector("form").elements;
  if(fields.product)fields.product.onchange=()=>{
    const product=products.find(p=>p.id===fields.product.value);
    if(!product)return;
    fields.service.value=product.name;
    fields.description.value=product.description||"";
    fields.amount.value=(Math.round(product.cents*product.units/1000)/100).toFixed(2);
    fields.currency.value=product.currency;
    fields.cycle.value=product.billing;
  };
}

function paymentPreview({escapeText:h,price},bill){
  const box=document.createElement("dialog");
  box.className="product-dialog billing-dialog";
  box.setAttribute("aria-label","Payment preview");
  const amount=price(bill.cents,bill.currency);
  box.innerHTML='<div class="split"><h2>Review payment</h2><span class="tag open">Preview</span></div>'+
    '<div class="row"><strong>'+h(bill.name)+'</strong><span>'+cycles[bill.cycle]+'</span></div>'+
    '<div class="row">Due date<strong>'+dateLabel(bill.date)+'</strong></div>'+
    '<div class="row">Payment amount<strong>'+bill.currency+" "+amount+'</strong></div>'+
    '<p class="billing-hint">Online payments aren’t connected yet. No payment information is collected and no charge will be made.</p>'+
    '<footer><button class="cancel">Close</button><button class="primary" disabled>Pay '+amount+'</button></footer>';
  document.body.append(box);
  box.onclose=()=>box.remove();
  box.querySelector(".cancel").onclick=()=>box.close();
  box.showModal();
}

export function billingPage(ctx,view,portal,content,actions){
  const {data,escapeText:h,price,today}=ctx;
  const clients=[...data.clients].sort((a,b)=>a.name.localeCompare(b.name));
  if(!portal&&!clients.length)clients.push({id:"example",name:"Example client"});
  const clientName=id=>clients.find(c=>c.id===id)?.name||"Client";
  function draw(){
    const customer=portal||view.preview;
    const bills=visibleBills(view,portal,today());
    const active=bills.filter(b=>!b.paused);
    const due=active.filter(b=>b.date<=today());
    const upcoming=active.map(b=>b.date>today()?b.date:nextCharge({
      date:b.date,billing:b.cycle,anchor:Number(b.date.slice(-2))
    })).filter(date=>date>today()).sort()[0];
    const amount=b=>price(b.cents,b.currency);
    const dueLabel=due.length===1?amount(due[0]):due.length+" bills";
    const button=(key,label,css="")=>'<button class="'+css+'" data-billing="'+key+'">'+label+'</button>';
    const summary=portal?(view.example?"Example bill":"Billing coming soon"):view.preview?"Client preview":"Preview only";
    const message=portal?(view.example?"Sample charges only. No payment is due.":"Recurring bills and online payments aren’t connected yet."):
      "Changes stay in this tab until refresh. No bills are sent or charged.";
    actions.innerHTML=portal?(view.example?button("example","Close example"):""):
      view.preview?button("back","Back to setup"):button("new","+ New recurring bill","primary");
    const filter='<select id="billing-client" aria-label="Filter bills by client"><option value="">All clients</option>'+
      clients.map(c=>option(c.id,c.name,view.client,h)).join("")+'</select>';
    const heading=customer?h(portal?clients[0].name:clientName(view.client)):"Recurring bills";
    const intro='<section class="panel billing-overview"><div class="split"><h2>'+heading+'</h2>'+(!customer?filter:"")+'</div>'+
      '<div class="billing-numbers"><div><small>Active schedules</small><strong>'+active.length+'</strong></div>'+
      '<div><small>Due now</small><strong>'+dueLabel+'</strong></div>'+
      '<div><small>Next due date</small><strong>'+(upcoming?dateLabel(upcoming):"—")+'</strong></div></div></section>';
    function card(b,i){
      const state=b.paused?"Paused":b.date<today()?"Overdue":b.date===today()?"Due today":"Upcoming";
      const label=b.paused?"":b.date<today()?"bad":b.date===today()?"unpaid":"open";
      const controls=customer?(b.paused?"":button("pay","Pay now","primary")):
        button("preview","Client view","primary")+button("edit","Edit")+button("pause",b.paused?"Resume":"Pause")+button("remove","Remove","link danger");
      return '<article class="panel recurring-bill" data-index="'+i+'"><div class="split"><span class="tag '+label+'">'+state+'</span><small>'+cycles[b.cycle]+'</small></div>'+
        '<div class="bill-service">'+(!customer?'<small>'+h(clientName(b.client))+'</small>':"")+'<h2>'+h(b.name)+'</h2>'+
        (b.description?'<p>'+h(b.description)+'</p>':"")+'</div>'+
        '<div class="bill-amount"><strong>'+amount(b)+'</strong> <small>'+b.currency+'</small>'+
        '<p>'+(b.paused?"Schedule paused":"Due "+dateLabel(b.date))+'</p></div>'+
        (controls?'<div class="tools">'+controls+'</div>':"")+'</article>';
    }
    const empty='<div class="panel empty billing-empty"><img src="assets/yeti-face.svg" alt=""><h3>No recurring bills yet</h3><p>'+
      (customer?"Your recurring services and due dates will appear here.":"Set up a service, choose a client and preview their payment screen.")+'</p>'+
      (!customer?button("new","Create a recurring bill","link"):portal?button("example","See a sample bill","link"):"")+'</div>';
    content.innerHTML='<div class="billing-notice"><span class="tag open">'+summary+'</span><p>'+message+'</p></div>'+intro+
      (bills.length?'<section class="billing-grid" aria-label="Recurring bills">'+bills.map(card).join("")+'</section>':empty)+
      (customer?'<section class="panel"><h2>Payment history</h2><p>No payments recorded.</p></section>':"");
    if(customer)ctx.listSearch.hide();
    else ctx.listSearch.bind("Billing",{clients,bills});
    const select=content.querySelector("#billing-client");
    if(select)select.onchange=()=>{view.client=select.value;draw();};
    for(const root of [actions,content])for(const el of root.querySelectorAll("[data-billing]"))el.onclick=()=>{
      const key=el.dataset.billing;
      const bill=bills[el.closest("[data-index]")?.dataset.index];
      if(portal&&key==="example")view.example=!view.example;
      else if(customer&&key==="pay")return paymentPreview(ctx,bill);
      else if(portal)return;
      else if(key==="back"){view.preview=false;view.client=view.previousClient;}
      else if(key==="preview"){view.previousClient=view.client;view.client=bill.client;view.preview=true;}
      else if(key==="new"||key==="edit")return editBill(ctx,view,clients,bill,draw);
      else if(key==="pause")bill.paused=!bill.paused;
      else if(key==="remove"&&confirm("Remove this bill from the preview?"))view.bills.splice(view.bills.indexOf(bill),1);
      draw();
    };
  }
  draw();
}
