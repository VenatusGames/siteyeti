import {doc,runTransaction,onSnapshot,updateDoc,serverTimestamp} from "firebase/firestore";
import {amounts,frequencyLabel} from "./amounts.js";
import {priceMarkup,linePriceMarkup} from "./price-markup.js";
import {confirmRemoval} from "./confirm-removal.js";
import {signaturePad} from "./signature-pad.js";

const status={draft:"Draft",accepted:"Approved",converted:"Invoiced",declined:"Declined"};
const final=p=>p.state==="accepted"||p.state==="converted";
export const needsSignature=p=>p.state==="sent"||(final(p)&&!p.clientSignature);
export const proposalStatus=p=>needsSignature(p)?"Awaiting signature":status[p.state]+(final(p)?" · Signed":"");
export function proposalBadges(p){
  if(needsSignature(p))return '<span class="tag signature-pending">Awaiting signature</span>';
  const state='<span class="tag '+(p.state==="declined"?"bad":"open")+'">'+status[p.state]+'</span>';
  return final(p)?'<span class="proposal-badges">'+state+'<span class="tag signature-signed">Signed</span></span>':state;
}
function signatureRecord(p,h){
  const sig=p.clientSignature;
  if(!sig)return "";
  const date=sig.signedAt?.toDate().toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"});
  const mark=sig.image?'<img src="'+h(sig.image)+'" alt="Drawn client signature">':'<strong>'+h(sig.name)+'</strong>';
  return '<div class="proposal-signed"><div><h3>Client signature</h3>'+mark+'</div>'+
    '<div><span class="tag signature-signed">Signed</span><small>'+h(date)+'</small></div></div>';
}
const reference=(db,id)=>doc(db,"proposals",id);
const stamp=revision=>({updated:serverTimestamp(),revision:revision+1});

// Only optional lines get decision slots. Required lines are included as a group.
export function selected(offer,choices){
  let index=0;
  return {...offer,items:offer.items.filter(item=>item.required||choices[index++]==="A")};
}
export function proposalShareIssue(offer){
  if(!offer.client?.trim())return "Enter a client name before sharing.";
  if(!offer.items.length)return "Add at least one item before sharing.";
  for(const [index,item] of offer.items.entries()){
    const label="Item "+(index+1);
    if(!item.name?.trim())return label+" needs a name. Edit the proposal to name or remove it.";
    if(item.free)continue;
    // A saved zero with an explicit full line discount is intentional.
    // Do not interpret an empty rate or a document discount as a free item.
    const raw=String(item.rate??"").trim(),rate=Number(raw);
    const fullDiscount=item.discount?.type==="percent"&&Number(item.discount.value)===100;
    if(raw&&Number.isFinite(rate)&&(rate>0||(rate===0&&fullDiscount)))continue;
    const name=item.name.trim().replace(/\s+/g," ");
    return label+" (“"+(name.length>45?name.slice(0,44)+"…":name)+"”) needs a positive rate or the Free checkbox.";
  }
  return "";
}
export async function prepareProposal({db,data},offer,revision){
  offer.number=offer.number.trim();
  if(!offer.number)throw Error("Enter a proposal number.");
  if(data.proposals.some(p=>p.id!==offer.id && JSON.parse(p.snapshot).number===offer.number))throw Error("This proposal number is already in use.");
  offer.email=offer.email.trim().toLowerCase();
  const linked=data.clients.find(c=>c.id===offer.clientId);
  if(linked)offer.email=linked.email;
  if(offer.email.length>254)throw Error("Check the client email address.");
  offer.signatures={};
  for(const item of offer.items){
    if(item.free)delete item.discount;
  }
  const snapshot=JSON.stringify(offer);
  if(new Blob([snapshot]).size>700000)throw Error("This proposal is too large to save.");
  const ref=reference(db,offer.id);
  await runTransaction(db,async tx=>{
    const old=(await tx.get(ref)).data();
    if((old?.revision||0)!==revision || (old && old.state!=="draft"))throw Error("This proposal has changed. Reopen the latest draft.");
    tx.set(ref,{snapshot,email:offer.email,clientId:offer.clientId||"",count:offer.items.length,optional:offer.items.filter(i=>!i.required).length,
      choices:"",active:false,state:"draft",...stamp(revision)});
  });
}
export function proposalList({btn,escapeText:h,price},list,cards=false){
  if(!list.length)return '<p class="empty">Create a proposal to let a client choose their services.</p>';
  const entries=list.map(p=>{
    const offer=JSON.parse(p.snapshot);
    const {total,originalTotal}=amounts(final(p)?selected(offer,p.choices):offer);
    const displayTotal=priceMarkup(n=>price(n,offer.currency),total,originalTotal);
    if(cards){
      const editable=p.state==="draft"||p.state==="sent";
      const client=offer.client||"No client selected";
      const count=final(p)?selected(offer,p.choices).items.length:p.count;
      return '<article class="record-card proposal-card" data-record="'+h(p.id)+'"><div class="proposal-heading"><strong title="'+h(offer.number)+'">'+h(offer.number)+'</strong>'+proposalBadges(p)+'</div>'+
        '<div class="record-copy"><h2 title="'+h(client)+'">'+h(client)+'</h2><p>'+h(offer.issue)+' · '+count+(count===1?" item":" items")+'</p></div>'+
        '<div><small>'+(final(p)?p.clientSignature?"Approved total":"Selected total":"All items")+'</small><strong class="record-price">'+displayTotal+'</strong></div>'+
        '<div class="record-actions">'+btn("Open","proposal-open",p.id,"primary")+(editable?btn("Edit","proposal-edit",p.id):"")+btn("Reuse","proposal-reuse",p.id)+btn("Delete","proposal-delete",p.id,"danger")+'</div></article>';
    }
    return '<div class="row"><div><strong>'+h(offer.number)+' · '+h(offer.client||"No client")+'</strong><small>'+h(p.email)+'</small></div>'+
      '<div class="tools"><strong>'+displayTotal+'</strong>'+proposalBadges(p)+
      btn("Open","proposal-open",p.id)+'</div></div>';
  }).join("");
  return cards?'<section class="widget-grid">'+entries+'</section>':entries;
}
function shareUrl(id){
  const url=new URL(location.href);
  url.hash="proposal/"+id;
  return url.href;
}
// Keep workspace controls and private review links outside the printable document.
function preview(ctx,p,offer,lines,chosen){
  const {escapeText:h,btn,data}=ctx;
  const recipient=data.clients.find(c=>c.id===p.clientId && c.active);
  const shareable=p.active&&recipient;
  const issue=p.state==="draft"&&proposalShareIssue(offer);
  const issued=offer.issue?new Date(offer.issue+"T12:00:00").toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"}):"";
  const party=(label,name,contact,address)=>'<div><h3>'+label+'</h3><strong>'+h(name)+'</strong>'+
    [contact,address].filter(Boolean).map(value=>'<p>'+h(value)+'</p>').join("")+'</div>';
  const totals=p.state==="declined"?'<strong class="sheet-declined">Proposal declined</strong>':
    '<div class="sheet-totals">'+summary(ctx,chosen,p.clientSignature?"Approved total":"Proposal total")+'</div>';
  const actions=[
    p.state==="draft"&&btn("Share proposal","proposal-share",p.id,"primary"),
    shareable&&btn("Copy review link","proposal-copy",p.id,"primary"),
    p.state==="accepted"&&p.clientSignature&&data.clients.some(c=>c.id===p.clientId)&&btn("Create invoice","proposal-convert",p.id),
    p.state==="converted"&&data.invoices.some(i=>i.id===p.id)&&btn("View invoice","edit",p.id),
    (p.state==="draft"||p.state==="sent")&&btn("Edit","proposal-edit",p.id),
    btn("Reuse","proposal-reuse",p.id),
    p.active&&btn(p.state==="sent"?"Withdraw":"Revoke link","proposal-revoke",p.id,"link danger"),
    btn("Delete","proposal-delete",p.id,"link danger")
  ].filter(Boolean).join("");
  return `<div class="proposal-preview">
    <div class="sheet-tools">
      <div class="split">${proposalBadges(p)}
        <div class="tools">${actions}</div>
      </div>
      ${shareable?'<details><summary>Private review link for '+h(recipient.email||recipient.username)+'</summary><input class="review-url" aria-label="Private review link" readonly value="'+h(shareUrl(p.id))+'"></details>':""}
      ${p.state==="sent"&&!recipient?'<p>Client access is disabled.</p>':""}
      ${issue?'<p class="danger" role="status">'+h(issue)+'</p>':""}
    </div>
    <article class="proposal-sheet" aria-label="Proposal ${h(offer.number)}">
      <div class="sheet-hero">
        <img class="sheet-hills" src="assets/alpine.svg" alt="">
        <div><h2>Proposal</h2><strong>${h(offer.number)}</strong></div>
        <img class="sheet-logo" src="assets/siteyeti.svg" alt="siteYeti">
      </div>
      <div class="sheet-body">
        <div class="sheet-parties">
          ${party("Prepared for",offer.client||"—",offer.email,offer.billing)}
          ${party("Prepared by",offer.sender,offer.contact,offer.address)}
          <div><h3>Issue date</h3><strong>${h(issued)}</strong><p>${h(offer.currency)}</p></div>
        </div>
        <div class="sheet-labels"><h3>Scope of work</h3><h3>Amount</h3></div>
        ${lines}
        <div class="sheet-summary">
          <div class="sheet-terms">${offer.notes?"<h3>Notes &amp; terms</h3><p>"+h(offer.notes)+"</p>":""}</div>
          ${totals}
        </div>
        ${signatureRecord(p,h)}
        <div class="sheet-foot"><img src="assets/yeti-face.svg" alt="">siteYeti <span>siteyeti.dev</span></div>
      </div>
    </article>
  </div>`;
}
export function proposalPage(ctx,p){
  const {escapeText:h,review,price}=ctx;
  const offer=JSON.parse(p.snapshot);
  const choosing=review && p.state==="sent";
  const money=n=>price(n,offer.currency);
  const all=amounts(offer);
  let slot=0;
  const lines=offer.items.map((item,i)=>{
    const line=all.lines[i];
    const index=item.required?null:slot++;
    const included=final(p)&&(item.required||p.choices[index]==="A");
    let action="";
    if(choosing&&!item.required)action='<div class="decision" role="group" aria-label="'+h(item.name)+'"><button data-slot="'+index+'" data-choice="A" aria-pressed="false">Approve</button><button data-slot="'+index+'" data-choice="D" aria-pressed="false">Decline</button></div>';
    else if(final(p)||p.state==="declined")action='<span class="tag '+(included?"paid":"bad")+'">'+(included?p.clientSignature?"Approved":"Selected":"Declined")+'</span>';
    else if(review&&item.required)action='<small>Included</small>';
    return '<div class="row service"><div class="service-copy"><h3>'+h(item.name||"Untitled item")+' <span class="tag '+(item.required?"open":"")+'">'+(item.required?"Required":"Optional")+'</span></h3>'+
      '<p class="description">'+h(item.description)+'</p><small>'+frequencyLabel(item.billing)+' · Qty '+h(item.qty)+(item.free?" · No charge":" × "+money(Math.round(Number(item.rate)*100)))+
      (line.saved?" · "+h(item.discount.label||"Discount")+" −"+money(line.saved):"")+'</small></div>'+
      '<div class="service-price"><strong>'+linePriceMarkup(money,line,item.free)+'</strong>'+action+'</div></div>';
  }).join("");
  const chosen=final(p)?selected(offer,p.choices):offer;
  if(!review)return preview(ctx,p,offer,lines,chosen);
  let instruction="";
  if(choosing)instruction=(p.count>p.optional?"Required items are included. ":"")+(p.optional?"Approve or decline every optional item. ":"")+"Sign below to approve, or decline the entire proposal.";
  if(final(p))instruction=p.clientSignature?"Your signature and selections are confirmed.":"Review your saved selections and sign below. Your selections are locked.";
  if(p.state==="declined")instruction="This proposal was declined. No invoice was created.";
  return '<section class="panel offer"><div class="split"><div><h2>'+h(offer.number)+' · '+h(offer.client)+'</h2><small>'+h(offer.sender)+' · '+h(offer.issue)+' · '+h(offer.currency)+'</small></div>'+proposalBadges(p)+'</div>'+
    '<p class="instruction">'+instruction+'</p>'+
    lines+(offer.notes?'<p class="description terms">'+h(offer.notes)+'</p>':"")+
    (p.state==="declined"?"":'<div id="proposal-total" aria-live="polite">'+summary(ctx,chosen,p.clientSignature?"Approved total":"Selected total")+'</div>')+
    (needsSignature(p)?'<fieldset class="proposal-sign"><legend>Client signature</legend>'+
      '<div class="signature-tools"><div class="finance-tabs" role="group" aria-label="Signature method">'+
      '<button type="button" id="proposal-draw" aria-pressed="false">Draw</button><button type="button" id="proposal-type" aria-pressed="true">Type</button></div>'+
      '<button type="button" class="link" id="proposal-clear">Clear</button></div>'+
      '<canvas id="proposal-ink" width="1200" height="360" aria-label="Draw your signature" hidden></canvas>'+
      '<input id="proposal-name" autocomplete="name" maxlength="120" aria-label="Type your full name to sign" placeholder="Type your full name to sign">'+
      '<label class="sign-consent"><input type="checkbox" id="proposal-consent" required>I agree to sign electronically and approve the selected items, pricing and terms above.</label></fieldset>'+
      '<footer>'+(choosing?'<button id="decline" class="danger">Decline proposal</button>':"")+'<button class="primary" id="accept" disabled>Sign and approve</button></footer>':
      signatureRecord(p,h))+'</section>';
}
function summary({price,escapeText:h},offer,label){
  const a=amounts(offer);
  const money=n=>price(n,offer.currency);
  const row=(key,value,original,style="")=>'<div class="split '+style+'"><span>'+key+'</span><strong>'+priceMarkup(money,value,original)+'</strong></div>';
  return (a.cycles.length?row("One-time",a.once,a.originalOnce)+a.cycles.map(c=>row(c.first,c.net,c.gross)).join(""):"")+
    row("Subtotal",a.subtotal,a.originalSubtotal)+(a.discount?row(h(offer.discount.label||"Discount"),-a.discount):"")+
    (Number(offer.tax)?row("Tax ("+h(offer.tax)+"%)",a.tax):"")+row(a.cycles.length?"First bill":label,a.total,a.originalTotal,"bill-total")+
    (a.cycles.length?a.cycles.map(c=>row(c.label+" thereafter",c.renewal,c.originalRenewal)).join("")+'<small>Item discounts repeat. Proposal discounts apply to the first bill only.</small>':"");
}
export function watchProposal(ctx){
  const {db,review,blocked,toast}=ctx;
  const ref=reference(db,review);
  const content=document.querySelector("#content");
  let clientId;
  const unavailable=()=>{
    if(!clientId)return blocked();
    content.innerHTML='<section class="panel"><h2>Proposal no longer available</h2><a href="#client/'+encodeURIComponent(clientId)+'">Back to Client Portal</a></section>';
  };
  document.querySelector("#title").textContent="Your proposal";
  return onSnapshot(ref,snap=>{
    if(snap.metadata.hasPendingWrites)return;
    const p=snap.data();
    if(!p?.active)return unavailable();
    clientId=p.clientId;
    content.innerHTML=proposalPage(ctx,{...p,id:review})+
      '<a class="out-link" href="#client/'+encodeURIComponent(p.clientId)+'">Back to Client Portal</a>';
    if(!needsSignature(p))return;
    const offer=JSON.parse(p.snapshot);
    const choosing=p.state==="sent";
    const choices=choosing?Array(p.optional).fill(""):p.choices.split("");
    const name=content.querySelector("#proposal-name");
    const consent=content.querySelector("#proposal-consent");
    const fieldset=content.querySelector(".proposal-sign");
    const accept=content.querySelector("#accept");
    const decline=content.querySelector("#decline");
    const controls=[...content.querySelectorAll("[data-slot]")];
    const pad=signaturePad({
      canvas:content.querySelector("#proposal-ink"),typed:name,
      draw:content.querySelector("#proposal-draw"),type:content.querySelector("#proposal-type"),
      clear:content.querySelector("#proposal-clear"),
      changed(){consent.checked=false;refresh();}
    });
    const refresh=()=>{
      const items=selected(offer,choices);
      const remaining=choices.filter(c=>!c).length;
      content.querySelector("#proposal-total").innerHTML=summary(ctx,items,"Selected total");
      fieldset.disabled=!!remaining||!items.items.length;
      const signed=name.hidden?pad.hasInk:/\p{L}/u.test(name.value);
      accept.disabled=fieldset.disabled||!signed||!consent.checked;
      accept.textContent=remaining?remaining+" left to review":items.items.length?"Sign and approve":"No items selected";
      for(const b of controls)b.setAttribute("aria-pressed",String(choices[b.dataset.slot]===b.dataset.choice));
    };
    for(const b of controls)b.onclick=()=>{
      if(choices[b.dataset.slot]!==b.dataset.choice)consent.checked=false;
      choices[b.dataset.slot]=b.dataset.choice;
      refresh();
    };
    consent.onchange=refresh;
    async function respond(yes){
      if(yes&&accept.disabled)return;
      const method=name.hidden?"with your drawn signature":"as "+name.value.trim();
      if(!confirm(yes?"Sign and approve "+method+"? Your selections will be final.":"Decline the entire proposal? No invoice will be created."))return;
      for(const b of [accept,decline,fieldset,...controls])if(b)b.disabled=true;
      try{
        const response=stamp(p.revision);
        if(choosing)Object.assign(response,{state:yes?"accepted":"declined",choices:yes?choices.join(""):""});
        if(yes){
          const mark=name.hidden?{image:pad.image()}:{name:name.value.trim()};
          response.clientSignature={...mark,uid:ctx.uid,signedAt:serverTimestamp()};
        }
        await updateDoc(ref,response);
      }catch{
        toast("Your response was not saved. Reload to check the latest proposal.");
        if(decline)decline.disabled=false;
        controls.forEach(b=>b.disabled=false);
        refresh();
      }
    }
    accept.onclick=()=>respond(true);
    if(decline)decline.onclick=()=>respond(false);
    refresh();
  },unavailable);
}
export async function proposalAction(ctx,action,id){
  const {db,edit,open,data,toast}=ctx;
  if(action==="proposal-new")return edit(null,true);
  if(action==="proposal-print")return window.print();
  const p=data.proposals.find(x=>x.id===id);
  const offer=JSON.parse(p.snapshot);
  const ref=reference(db,id);
  if(action==="proposal-open")return open(id);
  if(action==="proposal-reuse")return edit(null,true,null,offer);
  if(action==="proposal-edit" && p.state==="draft")return edit({...p,invoice:offer},true);
  if(action==="proposal-edit" && p.state==="sent"){
    if(!confirm("Withdraw this proposal to edit it? Your client will lose access until you share it again."))return;
    await updateDoc(ref,{state:"draft",active:false,...stamp(p.revision)});
    return edit({...p,revision:p.revision+1,state:"draft",invoice:offer},true);
  }
  if(action==="proposal-share"){
    const issue=proposalShareIssue(offer);
    if(issue)return toast(issue);
    const linked=data.clients.find(c=>c.id===p.clientId);
    if(!linked?.active||!(linked.email||linked.passwordUid))return toast("Link a client profile with an enabled login before sharing.");
    if(!confirm("Share this proposal and its notes in "+linked.name+"’s portal?"))return;
    await updateDoc(ref,{active:true,state:"sent",email:linked.email,...stamp(p.revision)});
    toast("Shared in the Client Portal. You can also copy the private review link.");
  }
  if(action==="proposal-copy"){
    await navigator.clipboard.writeText(shareUrl(id));
    toast("Private proposal link copied");
  }
  if(action==="proposal-revoke" && confirm("Remove the client’s access to this proposal?"))
    await updateDoc(ref,{state:p.state==="sent"?"draft":p.state,active:false,...stamp(p.revision)});
  if(action==="proposal-delete" && await confirmRemoval("proposal",[offer.number,offer.client].filter(Boolean).join(" · "),
    "This removes the proposal and any signature from both dashboards. Any invoice created from it will remain.")){
    await runTransaction(db,async tx=>{
      if((await tx.get(ref)).data()?.revision!==p.revision)throw Error("Proposal changed. Reload before deleting.");
      tx.delete(ref);
    });
    toast("Proposal deleted");
  }
  if(action==="proposal-convert")await convert(ctx,id);
}

// The team authorizes invoice creation. Concurrent staff tabs converge on one invoice.
async function convert({db,uid,today},id){
  const ref=reference(db,id);
  const invoiceRef=doc(db,"invoices",id);
  await runTransaction(db,async tx=>{
    const p=(await tx.get(ref)).data();
    if(p?.state!=="accepted"||!p.clientSignature)return;
    if(p.clientId&&!(await tx.get(doc(db,"clients",p.clientId))).exists())return;
    const invoice=selected(JSON.parse(p.snapshot),p.choices);
    if(!invoice.items.length || (await tx.get(invoiceRef)).exists())throw Error("Check the existing invoice before converting.");
    const due=new Date(today()+"T00:00:00Z");
    due.setUTCDate(due.getUTCDate()+14);
    invoice.proposalNumber=invoice.number;
    invoice.number="INV-P-"+id.slice(0,8).toUpperCase();
    invoice.issue=today();
    invoice.due=due.toISOString().slice(0,10);
    invoice.signatures={};
    tx.set(invoiceRef,{snapshot:JSON.stringify(invoice),clientId:p.clientId||"",state:"draft",paidAt:null,by:uid,...stamp(0)});
    tx.update(ref,{state:"converted",...stamp(p.revision)});
  });
}
export function convertAccepted(ctx){
  for(const p of ctx.data.proposals){
    if(p.state==="accepted"&&p.clientSignature)convert(ctx,p.id).catch(()=>ctx.toast("Automatic conversion failed. Open the approved proposal to retry."));
  }
}
