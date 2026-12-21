import {addDoc,collection,doc,runTransaction,serverTimestamp} from "firebase/firestore";

const currencies=["USD","CAD","GBP","EUR","AUD","NZD","INR","ZAR","PHP","SGD"];

function line(product){
  return {
    name:product.name, description:product.description,
    qty:String(product.units/1000), rate:(product.cents/100).toFixed(2),
    free:product.free, required:product.required, billing:product.billing||"once"
  };
}

function matching(products,search){
  const q=search.trim().toLowerCase();
  return products.filter(p=>[p.name,p.description,p.currency].some(s=>s.toLowerCase().includes(q)))
    .sort((a,b)=>a.name.localeCompare(b.name));
}

function details({escapeText:h,price},p){
  return '<div class="product-copy"><h3>'+h(p.name)+'</h3><p>'+h(p.description)+'</p>'+
    '<small>'+(p.billing==="monthly"?"Monthly":"One-time")+' · Qty '+p.units/1000+' · '+(p.required?"Required":"Optional")+' on proposals</small></div>'+
    '<strong class="product-price">'+(p.free?"Free":h(p.currency)+" "+price(p.cents,p.currency))+'</strong>';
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

export function productPage(ctx,content){
  const previous=content.querySelector(".product-search");
  const focus=previous && document.activeElement===previous;
  content.innerHTML='<section class="panel catalog"><div class="split"><h2>Product library</h2>'+searchBox+'</div>'+
    '<p>Shared with the team. Changes apply only to items you add in the future.</p><div class="product-list"></div></section>';
  const search=content.querySelector("input");
  search.value=previous?.value||"";
  if(focus)search.focus();
  search.oninput=()=>{
    content.querySelector(".product-list").innerHTML=matching(ctx.data.products,search.value).map(p=>
      '<div class="row">'+details(ctx,p)+'<div class="tools">'+ctx.btn("Edit","product-edit",p.id)+
      ctx.btn("Delete","product-delete",p.id,"link danger")+'</div></div>').join("")||
      '<div class="empty"><h3>'+(ctx.data.products.length?"No matching products":"Add your first product")+'</h3><p>'+
      (ctx.data.products.length?"Try a different name or description.":"Create a reusable service here or save an item from an invoice or proposal.")+'</p></div>';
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
  const box=dialog(existing?"Edit product":"New product",`
    <form class="product-form">
      <label>Product or service<input name="name" required maxlength="160" placeholder="Website maintenance" autofocus></label>
      <label>Description<textarea name="description" maxlength="4000" rows="3" placeholder="What’s included"></textarea></label>
      <div class="product-grid">
        <label>Unit price<input name="rate" type="number" step="0.01" min="0.01" max="99999999.99" required placeholder="0.00"></label>
        <label>Currency<select name="currency">${currencies.map(c=>'<option>'+c+'</option>').join("")}</select></label>
        <label>Quantity<input name="qty" type="number" step="0.001" min="0.001" max="99999" required></label>
      </div>
      <label>Billing frequency<select name="billing"><option value="once">One-time</option><option value="monthly">Recurring monthly</option></select></label>
      <div class="product-checks">
        <label><input type="checkbox" name="free">Free</label>
        <label><input type="checkbox" name="required">Required on proposals</label>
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
  field("required").checked=!!item.required;
  field("free").checked=!!item.free;
  field("free").onchange=()=>{field("rate").disabled=field("free").checked;};
  field("free").onchange();
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector(".primary");
    button.disabled=true;
    try{
      const free=field("free").checked;
      const product={
        name:field("name").value.trim(),description:field("description").value.trim(),
        units:Math.round(Number(field("qty").value)*1000),currency:field("currency").value,billing:field("billing").value,
        cents:free?0:Math.round(Number(field("rate").value)*100),free,required:field("required").checked,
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
  const box=dialog("Add products",'<p>Select one or more products priced in '+ctx.escapeText(currency)+'. You can edit each line after adding it.</p>'+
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
    add(items.map(line));
    box.close();
  };
  box.querySelector(".new").onclick=()=>{
    box.close();
    productForm(ctx,{currency},null,add);
  };
}
