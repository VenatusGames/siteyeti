import {amounts,savings,billingOptions,frequencies} from "./amounts.js";
import {signaturePad} from "./signature-pad.js";
import {priceMarkup,linePriceMarkup,paidPriceMarkup} from "./price-markup.js";
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const all = (s, el = document) => [...el.querySelectorAll(s)];
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const {initial, invoices, save, closeEditor, proposal, template} = window.editor;
const {clients,clientId,payment}=window.editor;
if(!proposal)$("#payment").textContent=payment;
if(!proposal && payment==="paid")$(".total label").firstChild.textContent="Total Paid ";
if(proposal){
  document.body.classList.add("proposal");
  $("h1").textContent="Proposal";
  $(".app-title").textContent="Proposal Studio";
  $(".details>div:nth-child(2) h2").textContent="Prepared For";
  $(".number input").setAttribute("aria-label","Proposal Number");
  $(".total label").firstChild.textContent="All Items ";
  $(".dates label:last-child").hidden=true;
  $(".signatures").hidden=true;
  $("#library").setAttribute("aria-label","Close Proposal");
  $("#invoiceDiscount").title="Proposal Discount";
  if(template){
    document.body.classList.add("template");
    $(".app-title").textContent="Proposal Templates";
    $("h1").textContent="Template";
    for(const el of all(".number,.details>div:nth-child(2),.dates,#print"))el.hidden=true;
    $("#templateInfo").hidden=false;
    $("#templateName").value=template.title;
    $("#templateName").oninput=persist;
    $("#create").classList.add("primary");
    $("#create").textContent="Save Template";
    $("#library").setAttribute("aria-label","Close Template");
  }
}
const blankItem = () => ({name:"", description:"", qty:"1", rate:""});
let current, edits = 0, saved = 0;
let contract;
if(proposal){
  const {contracts,contract:savedTerms}=window.editor;
  const select=$("#contractSelect"),title=$("#contractTitle"),body=$("#contractBody");
  $("#contractPicker").hidden=false;
  if(savedTerms)select.add(new Option(savedTerms.title+" · Saved copy","saved"));
  contracts.forEach((c,i)=>select.add(new Option(c.title+(i?"":" · Default"),c.templateId)));
  function choose(c){
    contract={...c};
    title.value=c.title;
    body.value=c.body;
  }
  choose(savedTerms||contracts[0]);
  $("#previewContract").onclick=()=>window.editor.previewContract(contract,template?null:current);
  select.onchange=()=>{
    choose(select.value==="saved"?savedTerms:contracts.find(c=>c.templateId===select.value));
    persist();
  };
  title.oninput=()=>{contract.title=title.value;persist();};
  body.oninput=()=>{contract.body=body.value;persist();};
}

function dateAfter(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
}
function displayDate(iso) {
  return iso ? new Date(iso + "T12:00:00").toLocaleDateString("en-US", {month:"short", day:"numeric", year:"numeric"}) : "";
}
function nextInvoice() {
  let last = 0;
  for (const doc of invoices) {
    const match = (proposal ? /^PRO-(\d+)$/i : /^INV-(\d+)$/i).exec(doc.number);
    if (match) last = Math.max(last, Number(match[1]));
  }
  return {
    id: crypto.randomUUID(), number:(proposal?"PRO-":"INV-") + String(last+1).padStart(3,"0"),
    sender:current?.sender || "siteYeti by VGDev LLC", contact:current?.contact ?? "vgdevmail@gmail.com",
    address:current?.address || "", client:"", email:"", billing:"",
    issue:dateAfter(), due:dateAfter(14), tax:"0", currency:current?.currency || "USD", notes:"",
    items:[blankItem()], signatures:{}
  };
}
function persist() {
  edits++;
  $("#status").textContent = "Unsaved changes";
  document.title = current.number + " - siteYeti";
}
function format(cents, currency = current.currency) {
  return (cents/100).toLocaleString("en-US",{style:"currency",currency,currencyDisplay:"narrowSymbol"});
}
function discountButton(button, discount, saved) {
  const invoice = button.id === "invoiceDiscount";
  button.classList.toggle("applied", !!discount);
  button.classList.toggle("no-saving", !saved);
  if (!discount) {
    button.innerHTML = icon("plus") + (invoice ? (proposal?"Add Proposal Discount":"Add Invoice Discount") : "Add Discount");
    button.title = invoice ? "Discount the subtotal before tax" : "Discount this line item";
    return;
  }
  const label = discount.label || (invoice ? (proposal?"Proposal Discount":"Invoice Discount") : "Discount");
  const percent = discount.type === "percent" ? " (" + discount.value + "%)" : "";
  button.textContent = label + percent + (invoice ? "" : " −" + format(saved));
  button.title = "Edit or Remove Discount";
  button.insertAdjacentHTML("beforeend",icon("pencil"));
}
$("#line").content.querySelector(".billing").innerHTML=billingOptions;
const recurring=frequencies.filter(f=>f.first);
for(const f of recurring){
  $("#subtotal").parentElement.insertAdjacentHTML("beforebegin",'<div hidden>'+f.first+'<output id="'+f.key+'"></output></div>');
  $("small.cycle").insertAdjacentHTML("beforebegin",'<div hidden>'+f.label+' thereafter<output id="renew-'+f.key+'"></output></div>');
}
function calculate() {
  const {lines,subtotal,discount,tax,total,cycles,once,originalSubtotal,originalTotal,originalOnce} = amounts(current);
  const hadDiscountedLines=!!$("#items .price-pair");
  for(const el of all(".cycle"))el.hidden=!cycles.length;
  $("#once").innerHTML=priceMarkup(format,once,originalOnce);
  for(const f of recurring){
    const cycle=cycles.find(c=>c.key===f.key);
    const first=$("#"+f.key),renewal=$("#renew-"+f.key);
    first.parentElement.hidden=renewal.parentElement.hidden=!cycle;
    if(cycle){
      first.innerHTML=priceMarkup(format,cycle.net,cycle.gross);
      renewal.innerHTML=priceMarkup(format,cycle.renewal,cycle.originalRenewal);
    }
  }
  const symbol = new Intl.NumberFormat("en-US",{style:"currency", currency:current.currency,currencyDisplay:"narrowSymbol"})
    .formatToParts(0).find(p => p.type === "currency").value;
  all(".row").forEach((row,i) => {
    $(".rate span",row).textContent = symbol;
    const item=current.items[i];
    const grip=$(".grip",row);
    grip.disabled=current.items.length<2||document.body.classList.contains("signed");
    grip.setAttribute("aria-label","Reorder "+(item.name||"item")+", position "+(i+1)+" of "+current.items.length);
    row.classList.toggle("is-free",!!item.free);
    $(".rate input",row).disabled=!!item.free || document.body.classList.contains("signed");
    $("output",row).innerHTML = linePriceMarkup(format,lines[i],item.free);
    discountButton($(".discount",row),current.items[i].discount,lines[i].saved);
  });
  $("#subtotal").innerHTML = priceMarkup(format,subtotal,originalSubtotal);
  discountButton($("#invoiceDiscount"),current.discount,discount);
  $("#discountAmount").textContent = discount ? "−" + format(discount) : "";
  $("#taxAmount").textContent = format(tax);
  $("#total").innerHTML = (signing?.state==="paid"?paidPriceMarkup:priceMarkup)(format,total,originalTotal);
  // The amount column changes width when the first or last line discount changes.
  if(hadDiscountedLines!==lines.some(line=>line.original>line.net))fitAll();
  $('[data-field="due"]').min = current.issue;
}
const discountType = $("#discountType"), discountValue = $("#discountValue");
let discountTarget, discountBase;
function readDiscount() {
  return {type:discountType.value, value:Number(discountValue.value), label:$("#discountLabel").value.trim()};
}
function previewDiscount() {
  const discount = readDiscount();
  discountValue.max = discount.type === "percent" ? "100" : "9999999999999.99";
  const saved = savings(discountBase,discount);
  const capped = discount.type === "fixed" && Math.round(discount.value * 100) > discountBase;
  $("#discountPreview").innerHTML = discountValue.validity.rangeOverflow ? "Enter a smaller discount." :
    "You save " + format(saved) + " · " + priceMarkup(format,discountBase-saved,discountBase) + " before tax" + (capped ? " (capped at the price)" : "");
}
function editDiscount(target) {
  discountTarget = target;
  const invoice = target === current;
  const totals = amounts(current);
  discountBase = invoice ? totals.subtotal : totals.lines[current.items.indexOf(target)].gross;
  $("#discountTitle").textContent = invoice ? (proposal?"Proposal Discount":"Invoice Discount") : "Item Discount";
  $("#discountHelp").textContent = invoice ? "Applies after item discounts and before tax." : "Applies to the full line amount, including quantity.";
  discountType.options[1].textContent = "Fixed (" + current.currency + ")";
  discountType.value = target.discount?.type || "percent";
  discountValue.value = target.discount?.value ?? "";
  $("#discountLabel").value = target.discount?.label || "";
  $("#deleteDiscount").hidden = !target.discount;
  previewDiscount();
  $("#discountDialog").showModal();
  discountValue.focus();
  discountValue.select();
}
function saveDiscount(discount) {
  if (discount) discountTarget.discount = discount;
  else delete discountTarget.discount;
  calculate();
  persist();
  $("#discountDialog").close();
}
$("#invoiceDiscount").onclick = () => editDiscount(current);
$("#discountForm").oninput = previewDiscount;
$("#discountForm").onsubmit = event => {
  event.preventDefault();
  saveDiscount(readDiscount());
};
$("#deleteDiscount").onclick = () => saveDiscount(null);
function resizeField(el) {
  if (el.tagName === "TEXTAREA") {
    el.style.height = "auto";
    el.style.height = (el.scrollHeight + el.offsetHeight - el.clientHeight) + "px";
  } else if (el.dataset.field === "number") {
    el.style.width = Math.max(7,el.value.length + 0.6) + "ch";
  }
}
function fitAll() { all("article textarea,.number input").forEach(resizeField); }
const items=$("#items");
function moveRow(row,to){
  const from=[...items.children].indexOf(row);
  if(from<0||from===to||!items.children[to]||document.body.classList.contains("signed"))return;
  const [item]=current.items.splice(from,1);
  current.items.splice(to,0,item);
  items.insertBefore(row,items.children[to+(from<to?1:0)]||null);
  calculate();
  persist();
  $(".grip",row).focus({preventScroll:true});
  $("#order-status").textContent=(item.name||"Item")+" moved to position "+(to+1)+" of "+current.items.length;
}

// Only move the real inputs on drop. Until then the original order stays intact,
// so cancelling a touch or pressing Escape does not modify the document.
let dragging=false;
items.addEventListener("contextmenu",event=>{
  if(event.target.closest(".grip"))event.preventDefault();
});
items.addEventListener("pointerdown",event=>{
  const grip=event.target.closest(".grip");
  if(!grip||grip.disabled||dragging||event.button!==0||!event.isPrimary)return;
  event.preventDefault();
  grip.focus({preventScroll:true});
  const row=grip.closest(".row");
  const rows=[...items.children];
  const from=rows.indexOf(row);
  const bounds=rows.map(el=>el.getBoundingClientRect());
  const start=event.clientY+window.scrollY;
  const id=event.pointerId;
  const top=$(".toolbar").getBoundingClientRect().bottom;
  let y=event.clientY,to=from,frame;
  // Capture on the stationary list so the pointer stays attached as rows shift.
  items.setPointerCapture(id);
  dragging=true;
  items.classList.add("sorting");
  row.classList.add("dragging");
  const listeners=new AbortController();
  const on=(el,type,fn)=>el.addEventListener(type,fn,{signal:listeners.signal});
  function preview(){
    const dy=y+window.scrollY-start;
    const {top,bottom,height}=bounds[from];
    row.style.transform="translateY("+Math.max(bounds[0].top-top,Math.min(bounds.at(-1).bottom-bottom,dy))+"px)";
    // The centered handle chooses the destination, even for unequal row heights.
    const center=top+height/2+dy;
    let target=from;
    while(target>0&&center<bounds[target].top)target--;
    while(target<rows.length-1&&center>=bounds[target].bottom)target++;
    if(target===to)return;
    to=target;
    rows.forEach((el,i)=>{
      if(i===from)return;
      const shift=i>=to&&i<from?height:i>from&&i<=to?-height:0;
      el.style.transform=shift?"translateY("+shift+"px)":"";
    });
  }
  function scroll(){
    if(!row.classList.contains("dragging"))return;
    const speed=Math.max(-16,Math.min(16,Math.min(0,y-top-50)+Math.max(0,y-innerHeight+50)));
    if(!speed)return;
    const before=window.scrollY;
    window.scrollBy(0,speed);
    if(window.scrollY===before)return;
    preview();
    frame=requestAnimationFrame(scroll);
  }
  function finish(drop){
    listeners.abort();
    cancelAnimationFrame(frame);
    dragging=false;
    if(items.hasPointerCapture(id))items.releasePointerCapture(id);
    items.classList.remove("sorting");
    row.classList.remove("dragging");
    rows.forEach(el=>el.style.transform="");
    if(drop)moveRow(row,to);
  }
  on(window,"pointermove",e=>{
    if(e.pointerId!==id)return;
    y=e.clientY;
    preview();
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(scroll);
  });
  on(window,"pointerup",e=>{if(e.pointerId===id){y=e.clientY;preview();finish(true);}});
  on(items,"lostpointercapture",e=>{if(e.target===items&&e.pointerId===id)finish(false);});
  on(window,"pointercancel",e=>{if(e.pointerId===id)finish(false);});
  on(window,"keydown",e=>{if(e.key==="Escape")finish(false);});
  const width=innerWidth;
  on(window,"resize",()=>{if(innerWidth!==width)finish(false);});
  for(const type of ["blur","beforeprint"])on(window,type,()=>finish(false));
});
items.addEventListener("keydown",e=>{
  if(!e.target.matches(".grip")||dragging||!["ArrowUp","ArrowDown"].includes(e.key))return;
  e.preventDefault();
  const row=e.target.closest(".row");
  moveRow(row,[...items.children].indexOf(row)+(e.key==="ArrowUp"?-1:1));
  e.target.scrollIntoView({block:"nearest"});
});
function addRow(item) {
  const row = $("#line").content.firstElementChild.cloneNode(true);
  $(".scope",row).value=item.required?"required":"optional";
  $(".billing",row).value=item.billing||"once";
  $(".billing",row).oninput=e=>{item.billing=e.target.value;};
  $(".scope",row).oninput=e=>{item.required=e.target.value==="required";};
  $(".free",row).checked=!!item.free;
  $(".free",row).oninput=e=>{item.free=e.target.checked;};
  $(".discount",row).onclick = () => editDiscount(item);
  $(".save-product",row).onclick = () => window.editor.saveProduct(item,current.currency);
  for (const field of all("[data-key]",row)) {
    field.value = item[field.dataset.key];
    field.oninput = () => { item[field.dataset.key] = field.value; };
  }
  $(".remove",row).onclick = () => {
    current.items.splice(current.items.indexOf(item),1);
    row.remove();
    if (!current.items.length) {
      const blank = blankItem();
      current.items.push(blank);
      addRow(blank);
    }
    calculate();
    persist();
  };
  $("#items").append(row);
  return row;
}
function openInvoice(doc) {
  current = doc;
  if(window.editor.scheduled){
    $(".signatures").hidden=true;
    $("#contractReference").hidden=false;
    $("#contractReference").textContent="Scheduled bill · VGDev LLC";
  }else if(window.editor.contractInvoice){
    $(".signatures").hidden=true;
    $("#contractReference").hidden=false;
    $("#contractReference").textContent="Signed agreement on file · VGDev LLC · Proposal "+current.proposalNumber;
  }
  current.clientId=clientId||"";
  const client=clients.find(c=>c.id===clientId);
  if(!initial && client){current.client=client.name;current.email=client.email;}
  if(clients.length && !window.editor.readOnly){
    $("#clientPicker").hidden=false;
    const picker=$("#clientSelect");
    picker.add(new Option("No linked profile",""));
    for(const c of clients)picker.add(new Option(c.name+" · "+(c.email||"No login email"),c.id));
    picker.value=current.clientId;
    picker.onchange=()=>{
      const c=clients.find(c=>c.id===picker.value);
      current.clientId=picker.value;
      if(c){
        current.client=c.name;
        current.email=c.email;
        $('[data-field="client"]').value=c.name;
        $('[data-field="email"]').value=c.email;
        $('[data-field="billing"]').value=current.billing="";
        fitAll();
      }
      persist();
    };
  }
  for (const field of all("[data-field]")) field.value = current[field.dataset.field];
  $("#items").replaceChildren();
  current.items.forEach(addRow);
  calculate();
  showSignatures();
  fitAll();
  document.title = current.number + " - siteYeti";
  window.scrollTo(0,0);
}
$("article").addEventListener("input", event => {
  const field = event.target;
  if (field.dataset.field === "due") current.customDue = true;
  if (field.dataset.field === "issue" && field.value && !current.customDue) {
    const due = new Date(field.value + "T00:00:00Z");
    due.setUTCDate(due.getUTCDate() + 14);
    current.due = due.toISOString().split("T")[0];
    $('[data-field="due"]').value = current.due;
  }
  if (field.dataset.field) current[field.dataset.field] = field.value;
  resizeField(field);
  calculate();
  persist();
});
$("#products").onclick = () => window.editor.pickProducts(current.currency,items=>{
  if (!items.length || document.body.classList.contains("signed")) return;
  const first=current.items[0];
  if(current.items.length===1 && !first.name && !first.description && first.qty==="1"
      && !first.rate && !first.discount && !first.required && !first.free && (!first.billing||first.billing==="once")){
    current.items.length=0;
    $("#items").replaceChildren();
  }
  current.items.push(...items);
  items.forEach(addRow);
  calculate();
  fitAll();
  persist();
});
$("#add").onclick = () => {
  const item = blankItem();
  current.items.push(item);
  const row = addRow(item);
  calculate();
  persist();
  $("textarea",row).focus();
};
$("#create").onclick = async () => {
  if (!valid()) return;
  const revision = edits;
  $("#create").disabled = true;
  $("#status").textContent = "Saving…";
  try {
    await save(structuredClone(current),contract,template?$("#templateName").value:"");
    saved = revision;
    $("#status").textContent = saved === edits ? "Saved" : "Unsaved changes";
  } catch (error) {
    $("#status").textContent = "Not saved";
    alert(error.message);
  } finally { $("#create").disabled = false; }
};
$("#library").onclick = () => {
  if (!$("#create").disabled && (edits === saved || confirm("Discard unsaved changes?"))) {
    window.onbeforeunload=null;
    closeEditor();
  }
};
window.onbeforeunload = event => {
  if (edits !== saved) { event.preventDefault(); event.returnValue = true; }
};
window.addEventListener("resize",fitAll);
document.fonts.ready.then(fitAll);

function valid() {
  for (const el of all("article input")) {
    if (!el.reportValidity()) return false;
  }
  return true;
}
let signing=window.editor.signing;
window.editor.refresh=info=>{
  const changed=signing?.state!==info.state;
  signing=info;
  if(changed)calculate();
  showSignatures();
};
function showSignatures() {
  if(signing){
    $("#payment").textContent=signing.paymentLabel||(signing.state==="paid"?"Paid":current.due&&current.due<dateAfter()?"Unpaid · overdue":"Unpaid");
    $(".total label").firstChild.textContent=signing.state==="paid"?"Total Paid ":"Total ";
    $("#signing").hidden=false;
    $("#step").textContent=signing.label;
    $("#sign-now").hidden=!signing.canSign;
    $("#withdraw").hidden=!window.editor.withdraw||signing.state!=="open";
  }
  current.signatures??={};
  const locked = window.editor.readOnly || Object.keys(current.signatures).length > 0;
  $("#clientSelect").disabled=locked;
  document.body.classList.toggle("signed",locked);
  for(const grip of all(".grip"))grip.disabled=locked||current.items.length<2;
  $("#locked").hidden = !locked || window.editor.readOnly;
  $("#create").hidden = window.editor.readOnly;
  for (const el of all("article input, article textarea, article select, .remove, #add, .discount, .save-product, #products")) el.disabled = locked;
  for(const rate of all(".is-free .rate input")) rate.disabled=true;
  for (const button of all(".sign")) {
    const key=button.dataset.side;
    button.disabled = !signing?.canSign||signing.side!==key;
    const live=signing?.signatures[key];
    const sig=live||(!signing||signing.state==="paid"?current.signatures[key]:null);
    button.innerHTML = button.disabled?"":icon("pen") + "<span>Sign Here</span>";
    button.nextElementSibling.textContent = !signing?"Available after issue":signing.state==="paid"?"":button.disabled?"Awaiting signature":"Your signature is needed";
    button.title = button.disabled?"":"Draw or type a signature";
    if (sig) {
      const image = new Image();
      image.src = sig.image;
      image.alt = button.getAttribute("aria-label");
      button.replaceChildren(image);
      button.nextElementSibling.textContent = "Signed " + (live?live.date:displayDate(sig.date));
    }
  }
}
$("#sign-now").onclick=()=>$('.sign:not(:disabled)')?.click();
$("#withdraw").onclick=async()=>{
  try{await window.editor.withdraw();}catch(error){alert(error.message);}
};
$("#unlock").onclick = () => {
  if (!confirm("Clear all signatures to edit this invoice?")) return;
  current.signatures = {};
  showSignatures();
  persist();
};
const typed=$("#typed");
const pad=signaturePad({canvas:$("#signDialog canvas"),typed,draw:$("#draw"),type:$("#type"),clear:$("#clear"),changed:updateSignActions});
let version,submitting=false;
function updateSignActions() {
  const empty = typed.hidden ? !pad.hasInk : !typed.value.trim();
  $("#apply").disabled = empty || submitting;
  for(const el of all("#signDialog button:not(#apply),#typed"))el.disabled=submitting;
}
for (const button of all(".sign")) button.onclick = () => {
  if (!valid()) return;
  version=signing.revision;
  $("#sign-error").textContent="";
  $("#signTitle").textContent = button.getAttribute("aria-label");
  pad.reset();
  pad.setMode(true);
  updateSignActions();
  $("#signDialog").showModal();
};
$("#signDialog").oncancel=e=>{if(submitting)e.preventDefault();};
$("#apply").onclick = async () => {
  if (submitting||$("#apply").disabled)return;
  submitting=true;
  updateSignActions();
  try{
    await window.editor.sign(pad.image(),version);
    $("#signDialog").close();
    pad.reset();
  }catch(error){
    $("#sign-error").textContent=error.message;
  }finally{
    submitting=false;
    updateSignActions();
  }
};
for (const button of all(".close")) button.onclick = () => button.closest("dialog").close();

// Print plain text so long fields wrap and blank placeholders never appear on paper.
function preparePrint() {
  all(".printed").forEach(el => el.remove());
  for (const el of all("article input, article textarea, article select")) {
    if(el.type==="checkbox") continue;
    const copy = document.createElement("span");
    copy.className = "printed" + (el.classList.contains("name") ? " name" : "");
    let value = el.value;
    if(el.classList.contains("scope"))value=proposal?el.selectedOptions[0].textContent:"";
    if(el.classList.contains("billing"))value=el.selectedOptions[0].textContent;
    if (el.type === "date") value = displayDate(value);
    if (el.dataset.key === "rate") value = format(Math.round(Number(value)*100));
    copy.textContent = value;
    el.after(copy);
  }
  $(".notes").classList.toggle("empty", !current.notes.trim());
  if(proposal){
    const agreement=document.createElement("section");
    agreement.className="printed print-agreement";
    const hero=document.createElement("div");
    hero.className="hero";
    hero.innerHTML='<img class="hills" src="assets/alpine.svg" alt=""><div><h1>Contract</h1><strong></strong></div><img class="logo" src="assets/siteyeti.svg" alt="siteYeti">';
    hero.querySelector("strong").textContent=current.number;
    const heading=document.createElement("h2");
    heading.textContent=contract.title;
    agreement.append(hero,heading,"VGDev LLC · "+current.client+" · "+current.number+"\n\n"+contract.body);
    $("main").append(agreement);
  }
  $(".totals").style.gridColumn = "2";
  $("#taxAmount").parentElement.classList.toggle("empty", !Number(current.tax));
}
window.addEventListener("beforeprint",preparePrint);
window.addEventListener("afterprint",() => {
  all(".printed").forEach(el => el.remove());
  all(".empty").forEach(el => el.classList.remove("empty"));
  $(".totals").style.gridColumn = "";
});
$("#print").onclick = () => { if (valid()) window.print(); };
if(window.editor.reuse){
  openInvoice({...nextInvoice(),...window.editor.reuse});
  if(!template?.existing)persist();
}else openInvoice(initial || nextInvoice());
