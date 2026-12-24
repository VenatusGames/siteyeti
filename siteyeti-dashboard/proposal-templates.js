import {doc,runTransaction,serverTimestamp} from "firebase/firestore";
import {amounts} from "./amounts.js";
import {terms} from "./contracts.js";
import {documentBanner,attachedContract,previewLines} from "./document-cards.js";
import {priceMarkup} from "./price-markup.js";
import {confirmRemoval} from "./confirm-removal.js";

const discount=d=>d?{type:d.type,value:d.value,label:d.label||""}:undefined;

// Copy only reusable fields in both directions. Existing proposals can contain
// client-specific payment notes. Only notes written in Templates are reusable.
export function reusableContent(offer,fromTemplate=false){
  const {sender,contact,address,currency,tax,items}=offer;
  return {sender:sender??"siteYeti by VGDev LLC",contact:contact??"",address:address??"",
    currency:currency||"USD",tax:tax??"0",discount:discount(offer.discount),
    notes:fromTemplate?offer.notes||"":"",
    items:items.map(i=>({name:i.name||"",description:i.description||"",qty:i.qty??"1",rate:i.rate??"",
      billing:i.billing||"once",required:!!i.required,free:!!i.free,discount:i.free?undefined:discount(i.discount)}))};
}

export function templateRecord(title,offer,agreement){
  title=title.trim();
  if(!title||title.length>120)throw Error("Enter a template name of up to 120 characters.");
  if(!offer.items.length||offer.items.some(i=>!i.name?.trim()))throw Error("Name each item before saving the template.");
  const snapshot=JSON.stringify(reusableContent(offer,true)),contract=terms(agreement);
  if(new Blob([snapshot,JSON.stringify(contract)]).size>560000)throw Error("Shorten the descriptions or contract before saving.");
  return {title,snapshot,contract};
}

export function writeTemplate({db,uid},id,revision,record){
  const ref=doc(db,"proposalTemplates",id);
  return runTransaction(db,async tx=>{
    const current=(await tx.get(ref)).data();
    if((current?.revision||0)!==revision)throw Error("This template changed. Reopen the latest version.");
    if(record)tx.set(ref,{...record,revision:revision+1,updated:serverTimestamp(),by:uid});
    else tx.delete(ref);
  });
}

export function proposalLibrary({data,btn,escapeText:h,price}){
  const cards=data.proposalTemplates.map(t=>{
    const remove=btn("Delete","template-delete",t.id,"danger");
    const header=documentBanner("Proposal","VGDev LLC",h);
    let content;
    try{
      const offer=reusableContent(JSON.parse(t.snapshot),true);
      const {lines,total,originalTotal,cycles}=amounts(offer);
      const money=n=>price(n,offer.currency);
      const count=offer.items.length;
      content='<div class="offer-meta"><span class="tag">Template</span><small>'+count+(count===1?" item":" items")+'</small></div>'+
        '<div class="invoice-party"><h4 title="'+h(t.title)+'">'+h(t.title)+'</h4></div>'+
        '<div class="offer-lines">'+attachedContract(t.contract,h)+previewLines(offer,lines,money,h,1)+'</div>'+
        '<div class="offer-bottom"><small>'+(cycles.length?"First Bill":"All Items")+'</small><strong>'+priceMarkup(money,total,originalTotal)+'</strong></div>'+
        '<div class="invoice-actions">'+btn("Use","template-use",t.id,"primary")+btn("Edit","template-edit",t.id)+remove+'</div>';
    }catch{
      content='<div class="offer-meta">Unable to load template</div><div class="invoice-party"><h4>'+h(t.title)+'</h4></div><div></div><div></div><div class="invoice-actions">'+remove+'</div>';
    }
    return '<article class="offer-tile proposal-card template-tile" aria-label="'+h(t.title)+'">'+header+content+'</article>';
  }).join("");
  return '<section class="offer-group contract-library"><h2>Proposal Templates</h2>'+
    (cards?'<div class="offer-grid">'+cards+'</div>':'<p class="empty">Create a template or open a proposal and choose Save as Template.</p>')+'</section>';
}

export async function templateAction(ctx,action,id){
  if(action==="template-new")return ctx.edit(null,true,null,{template:{}});
  const t=ctx.data.proposalTemplates.find(row=>row.id===id);
  if(!t)throw Error("This template is no longer available.");
  if(action==="template-delete"){
    if(await confirmRemoval("proposal template",t.title,"Existing proposals and contracts will stay unchanged.")){
      await writeTemplate(ctx,id,t.revision,null);
      ctx.toast("Template deleted");
    }
    return;
  }
  if(action==="template-edit"||action==="template-use")
    ctx.edit(null,true,null,{source:JSON.parse(t.snapshot),fromTemplate:true,contract:t.contract,template:action==="template-edit"?t:null});
}
