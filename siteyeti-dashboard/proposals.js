import {doc,runTransaction,onSnapshot,updateDoc,deleteField,serverTimestamp} from "firebase/firestore";
import {amounts,frequencyLabel} from "./amounts.js";
import {priceMarkup,linePriceMarkup} from "./price-markup.js";
import {confirmRemoval} from "./confirm-removal.js";
import {templates,terms,templateSheet} from "./contracts.js";
import {signaturePad} from "./signature-pad.js";
import {sheetHero,agreementSheet,documentBanner,previewLines,attachedContract} from "./document-cards.js";

const status={draft:"Draft",accepted:"Approved",converted:"Invoiced",declined:"Declined"};
const final=p=>p.state==="accepted"||p.state==="converted";
export const needsSignature=p=>p.state==="sent"||(final(p)&&!p.clientSignature);
export const needsContract=p=>!!(p.contract&&p.state==="accepted"&&p.clientSignature&&!p.clientContractSignature);
export const needsStudio=p=>!!(p.contract&&p.active&&p.state==="accepted"&&p.clientContractSignature&&!p.studioContractSignature);
export const proposalStatus=p=>needsContract(p)?"Awaiting client contract signature":needsStudio(p)?"Awaiting VGDev LLC signature":needsSignature(p)?"Awaiting signature":status[p.state]+(final(p)?" · Signed":"");
export function proposalBadges(p){
  if(p.contract&&p.state==="accepted"&&!p.active)return '<span class="tag">Access revoked</span>';
  if(needsContract(p)||needsStudio(p))return '<span class="tag signature-pending" title="'+proposalStatus(p)+'">'+(needsContract(p)?"Contract · Client to sign":"Contract · VGDev to sign")+'</span>';
  if(needsSignature(p))return '<span class="tag signature-pending">Awaiting signature</span>';
  const state='<span class="tag '+(p.state==="declined"?"bad":"open")+'">'+status[p.state]+'</span>';
  return final(p)?'<span class="proposal-badges">'+state+'<span class="tag signature-signed">Signed</span></span>':state;
}
function signatureRecord(p,h,sig=p.clientSignature,label="Client Signature"){
  if(!sig)return "";
  const date=sig.signedAt?.toDate().toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"});
  const mark=sig.image?'<img src="'+h(sig.image)+'" alt="Drawn '+label.toLowerCase()+'">':'<strong>'+h(sig.name)+'</strong>';
  return '<div class="proposal-signed"><div><h3>'+label+'</h3>'+mark+'</div>'+
    '<div><span class="tag signature-signed">Signed</span><small>'+h(date)+'</small></div></div>';
}
function creatorRecord(p,h){
  const sig=p.creatorSignature;
  return sig?signatureRecord(p,h,sig,"siteYeti Proposal Signature · "+h(sig.signer)):"";
}
const reference=(db,id)=>doc(db,"proposals",id);
const stamp=revision=>({updated:serverTimestamp(),revision:revision+1});

export function latestContract(p,data){
  if(!p||!["draft","sent"].includes(p.state)||p.clientSignature||p.clientContractSignature||p.studioContractSignature)return null;
  const source=templates(data).find(t=>t.id===(p.contract?.templateId||"default"));
  if(!source)return null;
  const next=terms(source);
  return p.contract?.title===next.title&&p.contract?.body===next.body?null:next;
}

function reviewRefresh(ctx,p,offer){
  const next=latestContract(p,ctx.data);
  if(!next)return ctx.toast("No contract update available.");
  const dialog=document.createElement("dialog");
  dialog.className="contract-dialog template-view refresh-dialog";
  dialog.setAttribute("aria-label","Update Contract");
  dialog.innerHTML='<div class="signed-actions"><button autofocus>Cancel</button><button class="primary">Use Latest Template</button></div>'+
    '<div class="refresh-details"><h2>Update Contract</h2><p>This replaces any custom terms on this proposal. Pricing stays the same.'+
    (p.state==="sent"?" The existing client link stays active.":"")+'</p>'+
    (p.contract?'<details><summary>Current Terms</summary><h3>'+ctx.escapeText(p.contract.title)+'</h3><p class="description">'+ctx.escapeText(p.contract.body)+'</p></details>':"")+
    '<p class="danger" role="alert"></p><h3>Latest Template</h3></div>'+templateSheet(ctx.escapeText,next,offer);
  const cancel=dialog.querySelector("button"),apply=dialog.querySelector(".primary");
  cancel.onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(cancel.disabled)e.preventDefault();};
  dialog.onclose=()=>dialog.remove();
  apply.onclick=async()=>{
    cancel.disabled=apply.disabled=true;
    try{
      const ref=reference(ctx.db,p.id);
      await runTransaction(ctx.db,async tx=>{
        const current=(await tx.get(ref)).data();
        if(!current||current.revision!==p.revision||current.state!==p.state)
          throw Error("The proposal changed. Close this preview and review it again.");
        const saved=await tx.get(doc(ctx.db,"contractTemplates",next.templateId));
        const check=latestContract(current,{contractTemplates:saved.exists()?[{...saved.data(),id:saved.id}]:[]});
        if(!check||check.templateId!==next.templateId||check.title!==next.title||check.body!==next.body)
          throw Error("The contract changed. Close this preview and review it again.");
        if(new Blob([current.snapshot,JSON.stringify(next)]).size>560000)throw Error("This proposal is too large to sign. Shorten the descriptions or terms.");
        tx.update(ref,{contract:next,...stamp(current.revision)});
      });
      dialog.close();
      ctx.toast("Contract updated for this proposal.");
    }catch(error){
      dialog.querySelector('[role="alert"]').textContent=error.message;
      cancel.disabled=apply.disabled=false;
    }
  };
  document.body.append(dialog);
  dialog.showModal();
}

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
export async function prepareProposal({db,data,uid},offer,revision,agreement){
  const contract=terms(agreement||templates(data)[0]);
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
  // Three 150 KB signatures and a compact creator mark must fit with the terms.
  if(new Blob([snapshot,JSON.stringify(contract)]).size>560000)throw Error("This proposal is too large to sign. Shorten the descriptions or terms.");
  const ref=reference(db,offer.id);
  await runTransaction(db,async tx=>{
    const old=(await tx.get(ref)).data();
    if((old?.revision||0)!==revision || (old && old.state!=="draft"))throw Error("This proposal has changed. Reopen the latest draft.");
    tx.set(ref,{snapshot,contract,creatorUid:old?.creatorUid||uid,email:offer.email,clientId:offer.clientId||"",count:offer.items.length,optional:offer.items.filter(i=>!i.required).length,
      choices:"",active:false,state:"draft",...stamp(revision)});
  });
}
export function proposalList({btn,escapeText:h,price},list,cards=false){
  if(!list.length)return '<p class="empty">Create a proposal to let a client choose their services.</p>';
  const entries=list.map(p=>{
    const offer=JSON.parse(p.snapshot);
    const chosen=final(p)?selected(offer,p.choices):offer;
    const {total,originalTotal,lines,cycles}=amounts(chosen);
    const money=n=>price(n,offer.currency);
    const displayTotal=priceMarkup(money,total,originalTotal);
    if(cards){
      const editable=p.state==="draft"||p.state==="sent";
      const client=offer.client||"No client selected";
      const count=chosen.items.length;
      const label=cycles.length?"First Bill":final(p)?p.clientSignature?"Approved Total":"Selected Total":"All Items";
      return '<article class="offer-tile proposal-card '+h(p.state)+'" data-record="'+h(p.id)+'">'+
        documentBanner("Proposal",offer.number,h)+
        '<div class="offer-meta proposal-meta">'+proposalBadges(p)+'<small>'+h(offer.issue)+'</small></div>'+
        '<div class="invoice-party"><h4 title="'+h(client)+'">'+h(client)+'</h4><small>'+count+(count===1?" item":" items")+'</small></div>'+
        '<div class="offer-lines">'+attachedContract(p.contract,h)+previewLines(chosen,lines,money,h,p.contract?1:2)+'</div>'+
        '<div class="offer-bottom"><small>'+label+'</small><strong>'+displayTotal+'</strong></div>'+
        '<div class="invoice-actions">'+btn("Open","proposal-open",p.id,"primary")+(editable?btn("Edit","proposal-edit",p.id):"")+btn("Reuse","proposal-reuse",p.id)+btn("Delete","proposal-delete",p.id,"danger")+'</div></article>';
    }
    const detail=[offer.number,p.email].filter(Boolean).join(" · ");
    return '<button class="recent-row" data-action="proposal-open" data-id="'+h(p.id)+'" title="'+h(detail)+'">'+
      '<span><strong>'+h(offer.client||"No client")+'</strong><small>'+h(detail)+'</small></span>'+
      '<span><strong>'+displayTotal+'</strong>'+proposalBadges(p)+'</span></button>';
  }).join("");
  return cards?'<section class="offer-grid">'+entries+'</section>':entries;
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
  const ownDraft=p.state==="draft"&&(!p.creatorUid||p.creatorUid===ctx.uid);
  const saved=ownDraft&&ctx.proposalSignature;
  const issued=offer.issue?new Date(offer.issue+"T12:00:00").toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"}):"";
  const party=(label,name,contact,address)=>'<div><h3>'+label+'</h3><strong>'+h(name)+'</strong>'+
    [contact,address].filter(Boolean).map(value=>'<p>'+h(value)+'</p>').join("")+'</div>';
  const totals=p.state==="declined"?'<strong class="sheet-declined">Proposal declined</strong>':
    '<div class="sheet-totals">'+summary(ctx,chosen,p.clientSignature?"Approved Total":"Proposal Total")+'</div>';
  const actions=ctx.signedCopy?"":[
    ownDraft&&btn(saved?"Sign & Share":"Set Up Signature","proposal-share",p.id,"primary"),
    shareable&&btn("Copy Review Link","proposal-copy",p.id,"primary"),
    needsStudio(p)&&btn("Countersign Contract","proposal-sign-contract",p.id,"primary"),
    !p.contract&&p.state==="accepted"&&p.clientSignature&&data.clients.some(c=>c.id===p.clientId)&&btn("Create Invoice","proposal-convert",p.id),
    p.state==="converted"&&data.invoices.some(i=>i.id===p.id)&&btn("View Invoice","edit",p.id),
    latestContract(p,data)&&btn("Update Contract","proposal-refresh",p.id),
    (p.state==="draft"||p.state==="sent")&&btn("Edit","proposal-edit",p.id),
    btn("Reuse","proposal-reuse",p.id),
    btn("Save as Template","proposal-template",p.id),
    p.active&&btn(p.state==="sent"?"Withdraw":"Revoke Link","proposal-revoke",p.id,"link danger"),
    btn("Delete","proposal-delete",p.id,"link danger")
  ].filter(Boolean).join("");
  const tools=ctx.signedCopy?"":`
    <div class="sheet-tools">
      <div class="split">${proposalBadges(p)}
        <div class="tools">${actions}</div>
      </div>
      ${shareable?'<details><summary>Private review link for '+h(recipient.email||recipient.username)+'</summary><input class="review-url" aria-label="Private review link" readonly value="'+h(shareUrl(p.id))+'"></details>':""}
      ${p.state==="sent"&&!recipient?'<p>Client access is disabled.</p>':""}
      ${p.state==="draft"&&!ownDraft?'<p>Only the creator can sign and share this draft. Use Reuse to create your own copy.</p>':""}
      ${ownDraft?'<p>'+(saved?"Your saved signature will be added when you share.":"Save a proposal signature in My Account before sharing.")+'</p>':""}
      ${issue?'<p class="danger" role="status">'+h(issue)+'</p>':""}
    </div>`;
  return `<div class="proposal-preview">${tools}
    <article class="proposal-sheet" aria-label="Proposal ${h(offer.number)}">
      ${sheetHero("Proposal",offer.number,h)}
      <div class="sheet-body">
        <div class="sheet-parties">
          ${party("Prepared For",offer.client||"—",offer.email,offer.billing)}
          ${party("Prepared by",offer.sender,offer.contact,offer.address)}
          <div><h3>Issue Date</h3><strong>${h(issued)}</strong><p>${h(offer.currency)}</p></div>
        </div>
        <div class="sheet-labels"><h3>Scope of Work</h3><h3>Amount</h3></div>
        ${lines}
        <div class="sheet-summary">
          <div class="sheet-terms">${offer.notes?"<h3>Notes &amp; Terms</h3><p>"+h(offer.notes)+"</p>":""}</div>
          ${totals}
        </div>
        ${creatorRecord(p,h)}${signatureRecord(p,h)}
        <div class="sheet-foot"><img src="assets/yeti-face.svg" alt="">siteYeti <span>siteyeti.dev</span></div>
      </div>
    </article>
    ${contractSection(ctx,p,offer)}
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
    return '<div class="row service"><div class="service-copy"><h3>'+h(item.name||"Untitled Item")+' <span class="tag '+(item.required?"open":"")+'">'+(item.required?"Required":"Optional")+'</span></h3>'+
      '<p class="description">'+h(item.description)+'</p><small>'+frequencyLabel(item.billing)+' · Qty '+h(item.qty)+(item.free?" · No charge":" × "+money(Math.round(Number(item.rate)*100)))+
      (line.saved?" · "+h(item.discount.label||"Discount")+" −"+money(line.saved):"")+'</small></div>'+
      '<div class="service-price"><strong>'+linePriceMarkup(money,line,item.free)+'</strong>'+action+'</div></div>';
  }).join("");
  const chosen=final(p)?selected(offer,p.choices):offer;
  if(!review)return preview(ctx,p,offer,lines,chosen);
  let instruction="";
  if(choosing)instruction=(p.count>p.optional?"Required items are included. ":"")+(p.optional?"Approve or decline every optional item. ":"")+"Sign below to approve, or decline the entire proposal.";
  if(final(p))instruction=p.clientSignature?"Your signature and selections are confirmed.":"Review your saved selections and sign below. Your selections are locked.";
  if(choosing&&p.contract)instruction+=" After approval, sign the contract on the next page of this document.";
  if(needsContract(p))instruction="Proposal approved. Review and sign the contract below to send it to VGDev LLC.";
  if(needsStudio(p))instruction="You signed the contract. VGDev LLC will countersign before issuing your invoice.";
  if(p.studioContractSignature)instruction="Both parties signed the agreement. You can find your invoice in the Client Portal.";
  if(p.state==="declined")instruction="This proposal was declined. No invoice was created.";
  return '<section class="panel offer">'+(p.contract?sheetHero("Proposal",offer.number,h):"")+
    '<div class="split"><div><h2>'+h(offer.number)+' · '+h(offer.client)+'</h2><small>'+h(offer.sender)+' · '+h(offer.issue)+' · '+h(offer.currency)+'</small></div>'+proposalBadges(p)+'</div>'+
    '<p class="instruction">'+instruction+(choosing&&p.contract?' <button id="go-agreement" type="button" class="link">Review Contract</button>':"")+'</p>'+
    lines+(offer.notes?'<p class="description terms">'+h(offer.notes)+'</p>':"")+
    (p.state==="declined"?"":'<div id="proposal-total" aria-live="polite">'+summary(ctx,chosen,p.clientSignature?"Approved Total":"Selected Total")+'</div>')+
    creatorRecord(p,h)+(needsSignature(p)?signatureFields("Client Signature","I agree to sign electronically and approve the selected items, pricing and terms above.",true)+
      '<footer>'+(choosing?'<button id="decline" class="danger">Decline Proposal</button>':"")+'<button class="primary" id="accept" disabled>Sign and Approve</button></footer>':
      signatureRecord(p,h))+'</section>'+contractSection(ctx,p,offer);
}
export function signatureFields(label,consent,drawFirst=false,previous=""){
  return '<fieldset class="proposal-sign"><legend>'+label+'</legend>'+
      (previous?'<label class="sign-consent reuse-mark"><input type="checkbox">Use my proposal signature</label>'+
        '<img class="previous-mark" alt="Your drawn proposal signature" src="'+previous+'" hidden>':"")+
      '<div class="signature-entry">'+
      '<div class="signature-tools"><div class="finance-tabs" role="group" aria-label="Signature method">'+
      '<button type="button" id="proposal-draw" aria-pressed="'+drawFirst+'">Draw</button><button type="button" id="proposal-type" aria-pressed="'+!drawFirst+'">Type</button></div>'+
      '<button type="button" class="link" id="proposal-clear">Clear</button></div>'+
      '<canvas id="proposal-ink" width="1200" height="360" aria-label="Draw your signature"'+(drawFirst?"":" hidden")+'></canvas>'+
      '<input id="proposal-name" autocomplete="name" maxlength="120" aria-label="Type your full name to sign" placeholder="Type your full name to sign"'+(drawFirst?" hidden":"")+'>'+
      '</div><label class="sign-consent"><input type="checkbox" id="proposal-consent" required>'+consent+'</label></fieldset>';
}
function contractForm(studio,previous=""){
  const label=studio?"VGDev LLC Signature":"Client Contract Signature";
  const consent="I am authorized to sign for "+(studio?"VGDev LLC":"the client named above")+". I agree to this contract and the approved proposal, and consent to sign electronically.";
  return '<form class="contract-sign">'+signatureFields(label,consent,!studio,previous)+
    '<p class="danger" role="alert"></p><footer>'+(studio?'<button type="button" class="cancel">Cancel</button>':"")+
    '<button class="primary" type="submit" disabled>'+(studio?"Countersign and Issue Invoice":"Sign Contract")+'</button></footer></form>';
}
function reusableDrawing(ctx,p){
  const mark=p.clientSignature;
  return ctx.review&&ctx.uid&&mark?.uid===ctx.uid&&mark.image?mark.image:"";
}
function contractSection(ctx,p,offer){
  const {escapeText:h,review,data,btn}=ctx;
  const agreement=p.contract||(p.state==="draft"&&terms(templates(data)[0]));
  if(!agreement)return "";
  const status=p.studioContractSignature?"Fully signed":needsStudio(p)?"Awaiting VGDev LLC signature":needsContract(p)?"Awaiting client signature":p.state==="declined"?"Declined":"Sign after proposal approval";
  const signing='<div class="agreement-marks">'+(p.clientContractSignature?signatureRecord(p,h,p.clientContractSignature,"Client Contract Signature"):"")+
    (p.studioContractSignature?signatureRecord(p,h,p.studioContractSignature,"VGDev LLC Signature"):"")+
    '</div>'+(review&&p.state==="sent"?'<button id="go-proposal" type="button">Back to Proposal</button>':"")+
    (review&&needsContract(p)?contractForm(false,h(reusableDrawing(ctx,p))):"")+
    (!review&&needsStudio(p)?btn("Countersign Contract","proposal-sign-contract",p.id,"primary"):"");
  return agreementSheet(h,agreement,{number:offer.number,client:offer.client,status,signing,signed:!!p.studioContractSignature,
    tools:review?'<button id="print-contract" class="link" type="button">Print / PDF</button>':""});
}
function bindContract(form,submit,previous=""){
  const find=s=>form.querySelector(s);
  const name=find("#proposal-name"),consent=find("#proposal-consent"),save=find('[type="submit"]');
  const fieldset=find("fieldset");
  const reuse=find(".reuse-mark input"),preview=find(".previous-mark");
  const refresh=()=>{save.disabled=fieldset.disabled||!consent.checked||!(reuse?.checked||(name.hidden?pad.hasInk:/\p{L}/u.test(name.value)));};
  const pad=signaturePad({
    canvas:find("#proposal-ink"),typed:name,draw:find("#proposal-draw"),type:find("#proposal-type"),clear:find("#proposal-clear"),
    changed(){consent.checked=false;refresh();}
  });
  if(reuse)reuse.onchange=()=>{
    find(".signature-entry").hidden=reuse.checked;
    preview.hidden=!reuse.checked;
    consent.checked=false;
    refresh();
  };
  consent.onchange=refresh;
  form.onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled)return;
    fieldset.disabled=save.disabled=true;
    const cancel=find(".cancel");
    if(cancel)cancel.disabled=true;
    try{
      const mark=reuse?.checked?{image:previous}:name.hidden?{image:pad.image()}:{name:name.value.trim()};
      await submit(mark);
    }catch(error){
      find('[role="alert"]').textContent="Signature could not be saved. "+error.message;
      if(cancel)cancel.disabled=false;
      fieldset.disabled=false;
      refresh();
    }
  };
}
function countersign(ctx,p,offer){
  const dialog=document.createElement("dialog");
  dialog.className="contract-dialog";
  dialog.innerHTML='<h2>Countersign for VGDev LLC</h2><p>'+ctx.escapeText(p.contract.title)+' · '+ctx.escapeText(offer.client)+' · '+ctx.escapeText(offer.number)+'</p>'+
    summary(ctx,selected(offer,p.choices),"Invoice Total")+'<label>Invoice Due Date<input type="date" required class="due" min="'+ctx.today()+'" value="'+new Date(Date.parse(ctx.today())+14*86400000).toISOString().slice(0,10)+'"></label><p>Signing issues the invoice. Confirm payment after receiving it.</p>'+contractForm(true);
  const form=dialog.querySelector("form");
  form.querySelector(".cancel").onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(form.querySelector("fieldset").disabled)e.preventDefault();};
  dialog.onclose=()=>dialog.remove();
  bindContract(form,async mark=>{
    const due=dialog.querySelector(".due");
    if(!due.reportValidity())throw Error("Select a valid due date.");
    await convert(ctx,p.id,{revision:p.revision,mark,due:due.value});
    dialog.close();
    ctx.toast("Contract signed. Invoice issued and awaiting payment.");
  });
  document.body.append(dialog);
  dialog.showModal();
}
function summary({price,escapeText:h},offer,label){
  const a=amounts(offer);
  const money=n=>price(n,offer.currency);
  const row=(key,value,original,style="")=>'<div class="split '+style+'"><span>'+key+'</span><strong>'+priceMarkup(money,value,original)+'</strong></div>';
  return (a.cycles.length?row("One-time",a.once,a.originalOnce)+a.cycles.map(c=>row(c.first,c.net,c.gross)).join(""):"")+
    row("Subtotal",a.subtotal,a.originalSubtotal)+(a.discount?row(h(offer.discount.label||"Discount"),-a.discount):"")+
    (Number(offer.tax)?row("Tax ("+h(offer.tax)+"%)",a.tax):"")+row(a.cycles.length?"First Bill":label,a.total,a.originalTotal,"bill-total")+
    (a.cycles.length?a.cycles.map(c=>row(c.label+" thereafter",c.renewal,c.originalRenewal)).join("")+'<small>Item discounts repeat. Proposal discounts apply to the first bill only.</small>':"");
}
export function watchProposal(ctx,openContract=false){
  const {db,review,blocked,toast}=ctx;
  const ref=reference(db,review);
  const content=document.querySelector("#content");
  let clientId,reviewedRevision;
  const unavailable=()=>{
    if(!clientId)return blocked();
    content.innerHTML='<section class="panel"><h2>Proposal No Longer Available</h2><a href="#client/'+encodeURIComponent(clientId)+'">Back to Client Portal</a></section>';
  };
  document.querySelector("#title").textContent="Your Proposal";
  return onSnapshot(ref,snap=>{
    if(snap.metadata.hasPendingWrites)return;
    const p=snap.data();
    if(!p?.active)return unavailable();
    if(p.state==="sent"&&reviewedRevision!=null&&p.revision!==reviewedRevision)
      toast("Contract updated. Review the new terms and confirm your choices again.");
    reviewedRevision=p.revision;
    clientId=p.clientId;
    document.querySelector("#title").textContent=p.contract?"Proposal & Contract":"Your Proposal";
    const back=p.studioContractSignature?"signed-documents":"proposals";
    content.innerHTML=proposalPage(ctx,{...p,id:review})+
      '<a class="out-link" href="#client/'+encodeURIComponent(p.clientId)+'/documents/'+back+'">Back to Client Portal</a>';
    if(openContract||needsContract(p))content.querySelector(".agreement")?.scrollIntoView({block:"start"});
    const print=content.querySelector("#print-contract");
    if(print)print.onclick=()=>window.print();
    const jump=content.querySelector("#go-agreement");
    if(jump){
      jump.onclick=()=>content.querySelector(".agreement").scrollIntoView();
      content.querySelector("#go-proposal").onclick=()=>content.querySelector(".offer").scrollIntoView();
    }
    if(needsContract(p)){
      const form=content.querySelector(".contract-sign");
      bindContract(form,async mark=>{
        await updateDoc(ref,{clientContractSignature:{...mark,uid:ctx.uid,signedAt:serverTimestamp()},...stamp(p.revision)});
      },reusableDrawing(ctx,p));
    }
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
      content.querySelector("#proposal-total").innerHTML=summary(ctx,items,"Selected Total");
      fieldset.disabled=!!remaining||!items.items.length;
      const signed=name.hidden?pad.hasInk:/\p{L}/u.test(name.value);
      accept.disabled=fieldset.disabled||!signed||!consent.checked;
      accept.textContent=remaining?remaining+" Left to Review":items.items.length?"Sign and Approve":"No Items Selected";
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
      if(!confirm(yes?"Sign and Approve "+method+"? Your selections will be final.":"Decline the entire proposal? No invoice will be created."))return;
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
  if(action==="proposal-refresh")return reviewRefresh(ctx,p,offer);
  if(action==="proposal-sign-contract"&&needsStudio(p))return countersign(ctx,p,offer);
  if(action==="proposal-reuse"||action==="proposal-template")
    return edit(null,true,null,{source:offer,contract:p.contract,template:action==="proposal-template"?{}:null});
  if(action==="proposal-edit" && p.state==="draft")return edit({...p,invoice:offer},true);
  if(action==="proposal-edit" && p.state==="sent"){
    if(!confirm("Withdraw this proposal to edit it? Your client will lose access until you share it again."))return;
    await updateDoc(ref,{state:"draft",active:false,creatorSignature:deleteField(),...stamp(p.revision)});
    return edit({...p,revision:p.revision+1,state:"draft",invoice:offer},true);
  }
  if(action==="proposal-share"){
    if(p.creatorUid&&p.creatorUid!==ctx.uid)return toast("Only this proposal’s creator can sign and share it.");
    if(!ctx.proposalSignature)return ctx.editAccount(true);
    const issue=proposalShareIssue(offer);
    if(issue)return toast(issue);
    const linked=data.clients.find(c=>c.id===p.clientId);
    if(!linked?.active||!(linked.email||linked.passwordUid))return toast("Link a client profile with an enabled login before sharing.");
    const contract=terms(p.contract||templates(data)[0]);
    if(new Blob([p.snapshot,JSON.stringify(contract)]).size>560000)return toast("This proposal is too large to sign. Shorten the descriptions or terms.");
    if(!confirm("Sign this proposal as "+ctx.reviewer+" with your saved signature and share it with "+linked.name+"? The attached contract “"+contract.title+"” will still need a separate countersignature."))return;
    const creatorSignature={...ctx.proposalSignature,uid:ctx.uid,signer:ctx.reviewer,signedAt:serverTimestamp()};
    await updateDoc(ref,{contract,creatorUid:ctx.uid,creatorSignature,active:true,state:"sent",email:linked.email,...stamp(p.revision)});
    toast("Shared in the Client Portal. You can also copy the private review link.");
  }
  if(action==="proposal-copy"){
    await navigator.clipboard.writeText(shareUrl(id));
    toast("Private proposal link copied");
  }
  if(action==="proposal-revoke" && confirm("Remove the client’s access to this proposal?"))
    await updateDoc(ref,{state:p.state==="sent"?"draft":p.state,active:false,
      ...(p.state==="sent"?{creatorSignature:deleteField()}:{}),...stamp(p.revision)});
  if(action==="proposal-delete" && await confirmRemoval("proposal",[offer.number,offer.client].filter(Boolean).join(" · "),
    "This deletes the proposal, attached contract and all signatures from both dashboards. Save a PDF first if you need a copy. Any invoice created from it will remain.")){
    await runTransaction(db,async tx=>{
      if((await tx.get(ref)).data()?.revision!==p.revision)throw Error("Proposal changed. Reload before deleting.");
      tx.delete(ref);
    });
    toast("Proposal deleted");
  }
  if(action==="proposal-convert")await convert(ctx,id);
}

// The team authorizes invoice creation. Concurrent staff tabs converge on one invoice.
async function convert({db,uid,today},id,countersignature){
  const ref=reference(db,id);
  const invoiceRef=doc(db,"invoices",id);
  await runTransaction(db,async tx=>{
    const p=(await tx.get(ref)).data();
    if(countersignature){
      if(!p||!needsStudio(p)||p.revision!==countersignature.revision)throw Error("This agreement changed. Reopen the proposal before signing.");
    }else if(p?.state!=="accepted"||!p.clientSignature||p.contract)return;
    if(p.clientId&&!(await tx.get(doc(db,"clients",p.clientId))).exists()){
      if(countersignature)throw Error("The client profile is no longer available.");
      return;
    }
    const invoice=selected(JSON.parse(p.snapshot),p.choices);
    if(!invoice.items.length || (await tx.get(invoiceRef)).exists())throw Error("Check the existing invoice before converting.");
    const due=new Date(today()+"T00:00:00Z");
    due.setUTCDate(due.getUTCDate()+14);
    invoice.proposalNumber=invoice.number;
    invoice.number="INV-P-"+id.slice(0,8).toUpperCase();
    invoice.issue=today();
    invoice.due=countersignature?.due||due.toISOString().slice(0,10);
    invoice.signatures={};
    const bill={snapshot:JSON.stringify(invoice),clientId:p.clientId||"",state:"draft",paidAt:null,by:uid,...stamp(0)};
    const change={state:"converted",...stamp(p.revision)};
    if(countersignature){
      change.studioContractSignature={...countersignature.mark,uid,signedAt:serverTimestamp()};
      bill.contractId=id;
      bill.state="open";
    }
    tx.set(invoiceRef,bill);
    tx.update(ref,change);
  });
}
export function convertAccepted(ctx){
  for(const p of ctx.data.proposals){
    if(!p.contract&&p.state==="accepted"&&p.clientSignature)convert(ctx,p.id).catch(()=>ctx.toast("Automatic conversion failed. Open the approved proposal to retry."));
  }
}
