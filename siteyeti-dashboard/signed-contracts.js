import {documentBanner,sheetHero,agreementParts} from "./document-cards.js";
import {amounts,frequencyLabel} from "./amounts.js";
import {selected} from "./proposals.js";

const dateOf=sig=>sig?.signedAt?.toDate();
const dateLabel=sig=>dateOf(sig).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
const timeLabel=sig=>dateOf(sig).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"})+" UTC";

// Pending writes have no confirmed signature time yet. Revoking client access
// keeps the staff copy available. No template or live client data enters the file.
export function signedFor(data,clientId,portal){
  if(!clientId)return [];
  return data.proposals.filter(p=>p.clientId===clientId&&(!portal||p.active)&&p.state==="converted"&&
    p.contract&&dateOf(p.clientSignature)&&dateOf(p.clientContractSignature)&&dateOf(p.studioContractSignature))
    .sort((a,b)=>dateOf(b.studioContractSignature)-dateOf(a.studioContractSignature));
}

export function signedCards({data,escapeText:h,btn},clientId,portal=false){
  const records=signedFor(data,clientId,portal);
  if(!records.length)return '<p class="contract-empty">Contracts will appear here once both parties have signed.</p>';
  return '<div class="offer-grid">'+records.map(p=>{
    const offer=JSON.parse(p.snapshot);
    const title=h(p.contract.title);
    return '<article class="offer-tile contract-tile" data-record="'+h(p.id)+'" aria-label="'+title+' · '+h(offer.number)+'">'+
      documentBanner("Contract",offer.number,h)+
      '<div class="offer-meta"><span class="tag signature-signed">Fully signed</span><small>'+dateLabel(p.studioContractSignature)+'</small></div>'+
      '<div class="contract-excerpt"><h4 title="'+title+'">'+title+'</h4><p>'+h(p.contract.body.slice(0,230).replace(/\s+/g," "))+'</p></div>'+
      '<div class="invoice-actions">'+btn("View","signed-view",p.id,"primary")+btn("Download PDF","signed-download",p.id)+'</div></article>';
  }).join("")+'</div>';
}

export function contractDocument(p,price){
  const offer=selected(JSON.parse(p.snapshot),p.choices);
  const money=value=>price(value,offer.currency);
  const bill=amounts(offer);
  const items=offer.items.map((item,i)=>{
    const {original,net,saved}=bill.lines[i];
    return {name:item.name,description:item.description,detail:frequencyLabel(item.billing)+" · Qty "+item.qty+" × "+money(Math.round(Number(item.rate||0)*100)),
      original:original>net?money(original):"",amount:item.free?"Free":money(net),
      saving:saved?(item.discount.label||"Discount")+" −"+money(saved):""};
  });
  const totals=[["Subtotal",money(bill.subtotal)]];
  if(bill.discount)totals.push([offer.discount.label||"Discount",money(-bill.discount)]);
  if(Number(offer.tax))totals.push(["Tax ("+offer.tax+"%)",money(bill.tax)]);
  totals.push([bill.cycles.length?"First bill":"Approved total",money(bill.total),true]);
  for(const cycle of bill.cycles)totals.push([cycle.label+" thereafter",money(cycle.renewal)]);
  const mark=(label,sig)=>({label,name:sig.name,image:sig.image,when:timeLabel(sig)});
  return {
    title:p.contract.title,number:offer.number,client:offer.client,currency:offer.currency,
    date:dateLabel(p.studioContractSignature),notes:offer.notes,items,totals,
    originalTotal:bill.originalTotal>bill.total?money(bill.originalTotal):"",
    renewalNote:bill.cycles.length?"Item discounts repeat. Proposal discounts apply to the first bill only.":"",
    paragraphs:agreementParts(p.contract.body),
    signatures:[mark("Client contract signature",p.clientContractSignature),mark("VGDev LLC signature",p.studioContractSignature)],
    approval:mark("Client proposal approval",p.clientSignature)
  };
}

export function showContract({escapeText:h,btn,price},p){
  const d=contractDocument(p,price);
  const dialog=document.createElement("dialog");
  dialog.className="signed-view";
  dialog.dataset.record=p.id;
  dialog.setAttribute("aria-labelledby","contract-heading");
  const signature=s=>'<div class="proposal-signed"><div><h3>'+s.label+'</h3>'+
    (s.image?'<img src="'+h(s.image)+'" alt="'+s.label+'">':'<strong>'+h(s.name)+'</strong>')+
    '</div><div><span class="tag signature-signed">Signed</span><small>'+h(s.when)+'</small></div></div>';
  dialog.innerHTML='<div class="signed-actions"><button type="button" autofocus>Close</button><span class="danger" role="alert"></span>'+
    btn("Download PDF","signed-download",p.id,"primary")+'</div>'+
    '<article class="proposal-sheet">'+sheetHero("Contract",d.number,h)+
    '<div class="sheet-body"><div class="split"><h2 id="contract-heading">'+h(d.title)+'</h2><span class="tag signature-signed">Fully signed</span></div>'+
    '<div class="sheet-parties"><div><h3>Client</h3><strong>'+h(d.client)+'</strong></div><div><h3>Provider</h3><strong>VGDev LLC</strong><small>siteYeti</small></div>'+
    '<div><h3>Signed on</h3><strong>'+d.date+'</strong></div></div>'+
    '<div class="sheet-labels"><h3>Agreement</h3></div><div class="agreement-copy">'+
    d.paragraphs.map(part=>(part.heading?'<h3>'+h(part.heading)+'</h3>':"")+'<p>'+h(part.body)+'</p>').join("")+'</div>'+
    d.signatures.map(signature).join("")+
    '<div class="sheet-labels"><h3>Approved scope · '+h(d.number)+'</h3><h3>'+h(d.currency)+'</h3></div>'+
    d.items.map(item=>'<div class="row service"><div class="service-copy"><h3>'+h(item.name)+'</h3><p class="description">'+h(item.description)+'</p>'+
      '<small>'+h(item.detail)+(item.saving?" · "+h(item.saving):"")+'</small></div><strong class="price-pair">'+
      (item.original?'<del>'+h(item.original)+'</del><ins>'+h(item.amount)+'</ins>':h(item.amount))+'</strong></div>').join("")+
    '<div class="sheet-summary"><div class="sheet-terms">'+(d.notes?'<h3>Notes &amp; terms</h3><p>'+h(d.notes)+'</p>':"")+'</div>'+
    '<div class="sheet-totals">'+d.totals.map(([name,value,total])=>'<div class="split '+(total?"bill-total":"")+'"><span>'+h(name)+'</span><strong>'+
      (total&&d.originalTotal?'<span class="price-pair"><del>'+h(d.originalTotal)+'</del><ins>'+h(value)+'</ins></span>':h(value))+'</strong></div>').join("")+
      (d.renewalNote?'<small>'+d.renewalNote+'</small>':"")+'</div></div>'+
    signature(d.approval)+'<div class="sheet-foot"><img src="assets/yeti-face.svg" alt="">siteYeti<span>siteyeti.dev</span></div></div></article>';
  dialog.querySelector("button").onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}
