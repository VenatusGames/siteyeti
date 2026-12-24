import {addDoc,collection,doc,runTransaction,serverTimestamp} from "firebase/firestore";
import {billingOptions,frequencyLabel} from "./amounts.js";
import {freePriceMarkup} from "./price-markup.js";

export const currencies=["USD","CAD","GBP","EUR","AUD","NZD","INR","ZAR","PHP","SGD"];

function line(product,currency=product.currency){
  // A free product may be used across currencies. Never relabel its original price.
  const cents=product.free&&currency===product.currency?product.originalCents||0:product.cents;
  return {
    name:product.name, description:product.description,
    qty:String(product.units/1000), rate:(cents/100).toFixed(2),
    free:product.free, billing:product.billing||"once"
  };
}

export function matching(products,search){
  const q=search.trim().toLowerCase();
  return products.filter(p=>[p.name,p.description,p.currency].some(s=>s.toLowerCase().includes(q)))
    .sort((a,b)=>a.name.localeCompare(b.name));
}

function productPrice({escapeText:h,price},p){
  const money=cents=>h(p.currency)+" "+price(cents,p.currency);
  return p.free?freePriceMarkup(money,p.originalCents):money(p.cents);
}

function details(ctx,p){
  const h=ctx.escapeText;
  return '<div class="product-copy"><h3>'+h(p.name)+'</h3><p>'+h(p.description)+'</p>'+
    '<small>'+frequencyLabel(p.billing)+' · Qty '+p.units/1000+'</small></div>'+
    '<strong class="product-price">'+productPrice(ctx,p)+'</strong>';
}

function dialog(title,html){
  const box=document.createElement("dialog");
  box.className="product-dialog";
  box.setAttribute("aria-label",title);
  box.innerHTML='<h2>'+title+'</h2>'+html;
  document.body.append(box);
  box.onclose=()=>box.remove();
  box.querySelector(".cancel").onclick=()=>box.close();
  box.showModal();
  return box;
}

const searchBox='<input type="search" class="product-search" placeholder="Search products and services" aria-label="Search products">';

// Reserve the price and buttons first. Fit the full name before any description lines.
function fitProductCopy({target:copy,contentRect:{height}}){
  if(!height)return;
  const title=copy.querySelector("h2"),description=copy.querySelector("p");
  title.style.fontSize="";
  title.style.wordBreak="";
  for(const size of [20,18,16,15,14,13]){
    if(title.offsetHeight<=height)break;
    title.style.fontSize=size+"px";
  }
  if(title.offsetHeight>height)title.style.wordBreak="break-all";
  const lines=Math.floor((height-title.offsetHeight-5)/parseFloat(getComputedStyle(description).lineHeight));
  description.hidden=lines<1||!description.textContent;
  description.style.webkitLineClamp=String(Math.max(1,Math.min(3,lines)));
}

export function productPage(ctx,content){
  const previous=content.querySelector(".product-search");
  const focus=previous && document.activeElement===previous;
  content.innerHTML='<section class="catalog"><div class="split"><p>Set required or optional on each proposal.</p>'+searchBox+'</div>'+
    '<div class="product-list widget-grid"></div></section>';
  const search=content.querySelector("input");
  const observer=new ResizeObserver(entries=>entries.forEach(fitProductCopy));
  search.value=previous?.value||"";
  if(focus)search.focus();
  search.oninput=()=>{
    observer.disconnect();
    content.querySelector(".product-list").innerHTML=matching(ctx.data.products,search.value).map(p=>
      '<article class="record-card product-card"><div class="split"><span class="tag open">'+frequencyLabel(p.billing)+'</span><small>Qty '+p.units/1000+'</small></div>'+
      '<div class="record-copy"><h2 title="'+ctx.escapeText(p.name)+'">'+ctx.escapeText(p.name)+'</h2><p>'+ctx.escapeText(p.description)+'</p></div>'+
      '<strong class="record-price">'+productPrice(ctx,p)+'</strong>'+
      '<div class="record-actions">'+ctx.btn("Edit","product-edit",p.id)+ctx.btn("Delete","product-delete",p.id,"link danger")+'</div></article>').join("")||
      '<div class="empty"><h3>'+(ctx.data.products.length?"No Matching Products":"Add Your First Product")+'</h3><p>'+
      (ctx.data.products.length?"Try a different name or description.":"Create a reusable service here or save an item from an invoice or proposal.")+'</p></div>';
    content.querySelectorAll(".record-copy").forEach(copy=>observer.observe(copy));
  };
  search.oninput();
}

async function changeProduct(db,product,changes){
  const ref=doc(db,"products",product.id);
  await runTransaction(db,async tx=>{
    const latest=(await tx.get(ref)).data();
    if(latest?.revision!==product.revision)throw Error("This product changed. Reopen it to see the latest version.");
    if(changes)tx.set(ref,changes);
    else tx.delete(ref);
  });
}

export async function productAction(ctx,action,id){
  if(action==="product-new")return productForm(ctx);
  const p=ctx.data.products.find(p=>p.id===id);
  if(!p)return;
  if(action==="product-edit")return productForm(ctx,{...line(p),currency:p.currency},p);
  if(action==="product-delete" && confirm('Delete “'+p.name+'” from the team library? Existing invoices and proposals will stay unchanged.')){
    await changeProduct(ctx.db,p,null);
    ctx.toast("Product removed");
  }
}

export function productForm(ctx,item={},existing=null,onSaved){
  const box=dialog(existing?"Edit Product":"New Product",`
    <form class="product-form">
      <label>Product or service<input name="name" required maxlength="160" placeholder="Website maintenance" autofocus></label>
      <label>Description<textarea name="description" maxlength="4000" rows="3" placeholder="What’s included"></textarea></label>
      <div class="product-grid">
        <label><span class="rate-title">Unit price</span><input name="rate" type="number" step="0.01" min="0.01" max="99999999.99" required placeholder="0.00"></label>
        <label>Currency<select name="currency">${currencies.map(c=>'<option>'+c+'</option>').join("")}</select></label>
        <label>Quantity<input name="qty" type="number" step="0.001" min="0.001" max="99999" required></label>
      </div>
      <label>Billing frequency<select name="billing">${billingOptions}</select></label>
      <div class="product-checks">
        <label><input type="checkbox" name="free">Free</label>
      </div>
      <p>These defaults can be changed on each document. Discounts stay on the individual invoice or proposal.</p>
      <p role="alert" class="danger"></p>
      <footer><button type="button" class="cancel">Cancel</button><button class="primary">Save product</button></footer>
    </form>`);
  const form=box.querySelector("form");
  const field=name=>form.elements.namedItem(name);
  field("name").value=(item.name||"").replace(/[\r\n]+/g," ");
  field("description").value=item.description||"";
  field("qty").value=item.qty||"1";
  field("billing").value=item.billing||"once";
  field("rate").value=item.rate||"";
  field("currency").value=item.currency||"USD";
  field("currency").disabled=!!onSaved;
  field("free").checked=!!item.free;
  field("free").onchange=()=>{
    const free=field("free").checked;
    field("rate").required=!free;
    field("rate").min=free?"0":"0.01";
    form.querySelector(".rate-title").textContent=free?"Original unit price (optional)":"Unit price";
  };
  field("free").onchange();
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector(".primary");
    button.disabled=true;
    try{
      const free=field("free").checked;
      const cents=Math.round(Number(field("rate").value)*100);
      const product={
        name:field("name").value.trim(),description:field("description").value.trim(),
        units:Math.round(Number(field("qty").value)*1000),currency:field("currency").value,billing:field("billing").value,
        // Legacy Firestore schema requires this placeholder. Product lines ignore it.
        cents:free?0:cents,free,required:false,
        ...(free&&cents>0?{originalCents:cents}:{}),
        revision:(existing?.revision||0)+1,by:ctx.uid,updated:serverTimestamp()
      };
      if(!product.name || product.name.length>160 || product.description.length>4000)
        throw Error("Enter a name up to 160 characters and a description up to 4,000 characters.");
      if(existing)await changeProduct(ctx.db,existing,product);
      else await addDoc(collection(ctx.db,"products"),product);
      box.close();
      if(onSaved)onSaved([line(product)]);
      ctx.toast(existing?"Product updated":"Saved to the product library");
    }catch(error){form.querySelector("[role=alert]").textContent=error.message;}
    finally{button.disabled=false;}
  };
}

export function pickProducts(ctx,currency,add){
  const box=dialog("Add Products",'<p>Select one or more products priced in '+ctx.escapeText(currency)+'. You can edit each line after adding it.</p>'+
    searchBox+'<div class="product-list"></div><footer><button class="link new">New product</button><button class="cancel">Cancel</button><button class="primary" disabled>Add selected</button></footer>');
  const options=ctx.data.products.filter(p=>p.currency===currency||p.free);
  const chosen=new Set();
  const list=box.querySelector(".product-list");
  const search=box.querySelector("input");
  const submit=box.querySelector(".primary");
  search.oninput=()=>{
    list.innerHTML=matching(options,search.value).map(p=>
      '<label class="row"><input type="checkbox" value="'+ctx.escapeText(p.id)+'" '+(chosen.has(p.id)?"checked":"")+'>'+details(ctx,p)+'</label>'
    ).join("")||'<p class="empty">'+(options.length?"No matches found.":"No products for this currency yet.")+'</p>';
  };
  search.oninput();
  list.onchange=event=>{
    const checkbox=event.target;
    if(checkbox.checked)chosen.add(checkbox.value);
    else chosen.delete(checkbox.value);
    submit.disabled=!chosen.size;
    submit.textContent=chosen.size?"Add selected ("+chosen.size+")":"Add selected";
  };
  submit.onclick=()=>{
    const items=[...chosen].map(id=>options.find(p=>p.id===id));
    if(items.some(p=>!ctx.data.products.some(now=>now.id===p.id&&now.revision===p.revision))){
      box.close();
      ctx.toast("The library changed. Reopen Add products to see current prices.");
      return;
    }
    add(items.map(product=>line(product,currency)));
    box.close();
  };
  box.querySelector(".new").onclick=()=>{
    box.close();
    productForm(ctx,{currency},null,add);
  };
}
