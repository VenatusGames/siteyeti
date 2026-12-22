import {collection,doc,runTransaction,serverTimestamp} from "firebase/firestore";
import {form} from "./clients.js";

const intervals={once:"One-time",weekly:"Weekly",monthly:"Monthly",quarterly:"Quarterly",semiannual:"Every 6 months",annual:"Annually"};
const months={monthly:1,quarterly:3,semiannual:6,annual:12};
const categories=["Domain","Hosting","Subscription","Software","Services","Other"];
const sum=list=>list.reduce((n,x)=>n+x.cents,0);
const dateLabel=iso=>new Date(iso+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
const line=client=>[client.name,client.contact,client.email,client.username].filter(Boolean).join(" ");
const sorted=clients=>[...clients].sort((a,b)=>a.name.localeCompare(b.name));
const option=(value,label,selected,h)=>'<option value="'+h(value)+'" '+(value===selected?"selected":"")+'>'+h(label)+'</option>';

// Keep the original billing day through short months and leap years.
export function nextCharge({billing,date,anchor}){
  if(billing==="once")return "";
  const d=new Date(date+"T00:00:00Z");
  if(billing==="weekly")d.setUTCDate(d.getUTCDate()+7);
  else{
    d.setUTCMonth(d.getUTCMonth()+months[billing]+1,0);
    d.setUTCDate(Math.min(anchor,d.getUTCDate()));
  }
  return d.toISOString().slice(0,10);
}

export function expenseSummary(rows,today){
  const paid=rows.filter(x=>x.paid).sort((a,b)=>b.date.localeCompare(a.date));
  const due=rows.filter(x=>!x.paid).sort((a,b)=>a.date.localeCompare(b.date));
  const recurring=due.filter(x=>x.billing!=="once");
  const annual=recurring.reduce((n,x)=>n+x.cents*(x.billing==="weekly"?52:12/months[x.billing]),0);
  const month=today.slice(0,7);
  return {paid,due,annual,spent:sum(paid),thisMonth:sum(paid.filter(x=>x.date.startsWith(month))),
    dueNow:sum(due.filter(x=>x.date<=today)),recurring:recurring.length};
}

export function matchingExpenses(rows,clients,money,{search,client,billing}){
  const names=new Map(clients.map(c=>[c.id,line(c)]));
  const terms=search.trim().toLowerCase().split(/\s+/);
  return rows.filter(x=>{
    if(x.currency!==money||billing&&x.billing!==billing)return false;
    if(client&&(x.clientId||"overhead")!==client)return false;
    const haystack=[x.name,x.vendor,x.category,x.notes,intervals[x.billing],x.clientId?names.get(x.clientId):"siteYeti overhead"].join(" ").toLowerCase();
    return terms.every(t=>haystack.includes(t));
  });
}

export function expensePage(ctx,container,filters){
  const {data,money,escapeText:h,btn,metric,today,price}=ctx;
  const clients=sorted(data.clients);
  const names=new Map(clients.map(c=>[c.id,c.name]));
  const search=document.querySelector("#expense-search");
  const caret=document.activeElement===search?search.selectionStart:null;
  container.innerHTML='<section class="panel expense-browser"><div class="expense-filters">'+
    '<input type="search" id="expense-search" aria-label="Search expenses" placeholder="Search client, expense, vendor…" value="'+h(filters.search)+'">'+
    '<select id="expense-client" aria-label="Filter by client"><option value="">All clients & overhead</option>'+
    option("overhead","siteYeti overhead",filters.client,h)+clients.map(c=>option(c.id,c.name,filters.client,h)).join("")+'</select>'+
    '<select id="expense-billing" aria-label="Filter by frequency"><option value="">All frequencies</option>'+
    Object.entries(intervals).map(([k,v])=>option(k,v,filters.billing,h)).join("")+'</select>'+
    '<button class="link" id="expense-reset">Clear</button></div><small id="expense-count" role="status"></small></section>'+
    '<div id="expense-results"></div>';
  const find=s=>container.querySelector(s);
  function row(x){
    const late=!x.paid&&x.date<today();
    const owner=x.clientId?names.get(x.clientId)||"Linked client":"siteYeti overhead";
    return '<article class="expense-row"><div><strong>'+h(x.name)+'</strong><small>'+h([owner,x.category,x.vendor].filter(Boolean).join(" · "))+'</small>'+
      (x.notes?'<small class="expense-note">'+h(x.notes)+'</small>':"")+'</div>'+
      '<div><span class="tag">'+intervals[x.billing]+'</span><small class="'+(late?"danger":"")+'">'+
      (x.paid?"Paid ":late?"Overdue · ":"Due ")+h(dateLabel(x.date))+'</small></div>'+
      '<strong class="expense-price">'+price(x.cents,x.currency)+'</strong>'+
      '<div class="tools">'+(!x.paid?btn("Mark paid","expense-pay",x.id,"primary"):"")+btn("Edit","expense-edit",x.id)+
      btn("Delete","expense-delete",x.id,"link danger")+'</div></article>';
  }
  function update(){
    const rows=matchingExpenses(data.expenses,clients,money,filters);
    const {paid,due,annual,spent,thisMonth,dueNow,recurring}=expenseSummary(rows,today());
    const filtered=!!(filters.search||filters.client||filters.billing);
    find("#expense-count").textContent=due.length+" scheduled · "+paid.length+" paid · "+money+(filtered?" · Totals reflect these filters":"");
    find("#expense-reset").disabled=!filtered;
    find("#expense-results").innerHTML='<div class="stats">'+
      metric("Spent this month",price(thisMonth),"Payments recorded")+
      metric("Total spent",price(spent),"All recorded payments")+
      metric("Monthly estimate",price(Math.round(annual/12)),recurring+" recurring costs")+
      metric("Annual estimate",price(annual),"Recurring costs only")+'</div>'+
      (rows.length?
        '<section class="panel"><div class="split"><h2>Scheduled expenses</h2><strong class="'+(dueNow?"danger":"")+'">'+price(dueNow)+' due now</strong></div>'+
        (due.map(row).join("")||'<p>No scheduled payments.</p>')+'</section>'+
        '<section class="panel"><h2>Payment history</h2>'+(paid.map(row).join("")||'<p>No payments recorded yet.</p>')+'</section>':
        '<section class="panel empty"><img src="assets/yeti-face.svg" alt=""><h2>'+(filtered?"No matching expenses":"No expenses in "+money+" yet")+'</h2><p>'+
        (filtered?"Try another search or clear the filters.":"Add a domain, subscription or one-time cost to get started.")+'</p></section>');
  }
  for(const key of ["search","client","billing"]){
    const field=find("#expense-"+key);
    field.oninput=()=>{filters[key]=field.value;update();};
  }
  find("#expense-reset").onclick=()=>{
    for(const key of ["search","client","billing"])filters[key]=find("#expense-"+key).value="";
    update();
    find("#expense-search").focus();
  };
  update();
  if(caret!=null){
    find("#expense-search").focus({preventScroll:true});
    find("#expense-search").setSelectionRange(caret,caret);
  }
}

// Each schedule has a single next payment. Paying it records that occurrence
// and creates its successor atomically, even if two admins have it open.
async function saveExpense({db,uid},old,entry,renewal){
  const expenses=collection(db,"expenses");
  const ref=old?doc(expenses,old.id):doc(expenses);
  const future=renewal?doc(expenses):null;
  await runTransaction(db,async tx=>{
    if(old&&(await tx.get(ref)).data()?.revision!==old.revision)throw Error("This expense changed. Reopen the latest entry.");
    if(!entry){tx.delete(ref);return;}
    const stamp={updated:serverTimestamp(),by:uid};
    tx.set(ref,{...entry,...stamp,revision:(old?.revision||0)+1});
    if(future)tx.set(future,{...renewal,...stamp,revision:1});
  });
}

export async function expenseAction(ctx,action,id){
  const {data,money,filters,escapeText:h,today,price,toast}=ctx;
  const old=data.expenses.find(x=>x.id===id);
  if(action!=="expense-new"&&!old)throw Error("Expense no longer available.");
  if(action==="expense-delete"){
    const note=old.paid?"This removes this payment from spending totals. Future renewals stay scheduled.":
      "This removes the scheduled cost and stops future renewals here. Previous payments stay in history.";
    if(confirm("Delete "+old.name+"? "+note+" This does not cancel any vendor subscription.")){
      await saveExpense(ctx,old,null);
      toast("Expense deleted");
    }
    return;
  }
  const paying=action==="expense-pay";
  const currency=old?.currency||money;
  const selected=old?.clientId??(filters.client==="overhead"?"":filters.client);
  const billing=old?.billing||filters.billing||"once";
  const date=paying?today():old?.date||today();
  const amount='<label>Amount per payment ('+currency+')<input type="number" inputmode="decimal" name="amount" required min="0.01" max="99999999.99" step="0.01" value="'+(old?(old.cents/100).toFixed(2):"")+'"></label>';
  const dateField='<label><span class="date-label">Payment date</span><input type="date" required name="date" min="1900-01-01" max="9999-12-31" value="'+h(date)+'"></label>';
  const title=paying?"Record payment":old?old.paid?"Edit payment":"Edit scheduled expense":"Add expense";
  const fields=paying?'<p>'+h(old.name)+' · '+price(old.cents,currency)+' due '+dateLabel(old.date)+'</p><div class="expense-fields">'+amount+dateField+'</div>':
    '<label>Expense name<input required maxlength="160" name="name" placeholder="example.com renewal" value="'+h(old?.name)+'"></label>'+
    '<div class="expense-fields"><label>Category<select name="category">'+categories.map(x=>option(x,x,old?.category,h)).join("")+'</select></label>'+
    '<label>Vendor (optional)<input name="vendor" maxlength="120" placeholder="Provider" value="'+h(old?.vendor)+'"></label>'+
    amount+'<label>Frequency<select name="billing" '+(old?.paid?"disabled":"")+'>'+Object.entries(intervals).map(([k,v])=>option(k,v,billing,h)).join("")+'</select></label>'+
    dateField+'<label>Payment status<select name="status" '+(old?"disabled":"")+'><option value="paid">Already paid</option><option value="scheduled" '+(old&&!old.paid?"selected":"")+'>Scheduled</option></select></label></div>'+
    '<label>Client (optional)<select name="clientId"><option value="">siteYeti overhead</option>'+sorted(data.clients).map(c=>option(c.id,c.name,selected,h)).join("")+'</select></label>'+
    '<label>Notes (optional)<input name="notes" maxlength="400" value="'+h(old?.notes)+'"></label>';
  const box=form(title,fields+'<p class="schedule-note"></p>',async values=>{
    const paid=paying||(old?old.paid:values.status==="paid");
    const cents=Math.round(Number(values.amount)*100);
    if(!Number.isSafeInteger(cents)||cents<1)throw Error("Enter a positive amount.");
    if(paid&&values.date>today())throw Error("A payment date cannot be in the future.");
    const {name,category,vendor,clientId,notes}=paying?old:values;
    if(!name.trim())throw Error("Enter an expense name.");
    const anchor=old&&(paying||old.date===values.date)?old.anchor:Number(values.date.slice(-2));
    const entry={name:name.trim(),vendor:vendor.trim(),clientId,notes:notes.trim(),category,cents,currency,
      billing:values.billing||billing,date:values.date,anchor,paid};
    const next=paid&&!old?.paid?nextCharge(paying?old:entry):"";
    const renewal=next?{...entry,paid:false,date:next,cents:paying?old.cents:cents}:null;
    await saveExpense(ctx,old,entry,renewal);
    toast(next?"Payment saved · Next due "+dateLabel(next):"Expense saved");
  });
  box.classList.add("expense-dialog");
  if(paying)box.querySelector(".primary").textContent="Record payment";
  const fieldsUI=box.querySelector("form").elements;
  function explain(){
    const paid=paying||fieldsUI.status.value==="paid";
    fieldsUI.date.max=paid?today():"9999-12-31";
    box.querySelector(".date-label").textContent=paid?"Payment date":"Next due date";
    const next=paid&&!old?.paid&&fieldsUI.date.value?nextCharge(paying?old:{
      billing:fieldsUI.billing.value,date:fieldsUI.date.value,anchor:Number(fieldsUI.date.value.slice(-2))}):"";
    box.querySelector(".schedule-note").textContent=old?.paid?"Changes apply only to this payment.":next?
      "Next due "+dateLabel(next)+". Each renewal counts toward spending when marked paid.":paid?
      "This payment will count toward spending.":"Scheduled costs count toward spending when marked paid.";
  }
  box.querySelector("form").oninput=explain;
  explain();
}
