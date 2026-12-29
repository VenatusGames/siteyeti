import {amounts,frequencies} from "./amounts.js";
import {isOverdue} from "./client-balances.js";
import {businessDate,paymentState,payable} from "./functions/billing-core.js";
import {checkoutAction} from "./functions/payment-policy.js";
import {priceMarkup,linePriceMarkup,paidPriceMarkup} from "./price-markup.js";

export function sheetHero(title,number,h){
  return '<div class="sheet-hero"><img class="sheet-hills" src="assets/alpine.svg" alt="">'+
    '<div><h2>'+title+'</h2><strong>'+h(number)+'</strong></div><img class="sheet-logo" src="assets/siteyeti.svg" alt="siteYeti"></div>';
}

export function agreementParts(body){
  return body.split(/\n\s*\n/).map(paragraph=>{
    const [heading,...lines]=paragraph.split("\n");
    return /^\d+\. /.test(heading)&&lines.length?{heading,body:lines.join("\n")}:{body:paragraph};
  });
}

export function agreementSheet(h,agreement,{number,client,status,signed=false,tools="",signing=""}){
  const copy=agreementParts(agreement.body).map(part=>(part.heading?'<h3>'+h(part.heading)+'</h3>':"")+'<p>'+h(part.body)+'</p>').join("");
  const reference=number||"Template";
  return '<article class="agreement proposal-sheet" aria-label="Contract for '+h(reference)+'">'+sheetHero("Contract",reference,h)+
    '<div class="sheet-body"><div class="split"><span class="tag '+(signed?"signature-signed":"open")+'">'+h(status)+'</span>'+tools+'</div>'+
    '<h2>'+h(agreement.title)+'</h2><p class="parties">VGDev LLC (siteYeti) &amp; '+h(client||"Client")+(number?" · Proposal "+h(number):"")+'</p>'+
    '<div class="agreement-copy">'+copy+'</div>'+signing+
    '<div class="sheet-foot"><img src="assets/yeti-face.svg" alt="">siteYeti <span>siteyeti.dev</span></div></div></article>';
}

export function documentBanner(title,number,h){
  return '<div class="offer-banner"><div><h3>'+title+'</h3><span title="'+h(number)+'">'+h(number)+
    '</span></div><img src="assets/siteyeti.svg" alt=""></div>';
}

export function attachedContract(contract,h){
  return contract?'<div class="attached-contract"><span title="'+h(contract.title)+'">Contract · '+h(contract.title)+'</span></div>':"";
}

export function previewLines(doc,lines,money,h,limit){
  return doc.items.slice(0,limit).map((item,i)=>{
    const unit=frequencies.find(f=>f.key===item.billing)?.unit;
    const amount=linePriceMarkup(money,lines[i],item.free,unit?"/"+unit:"");
    return '<div><span title="'+h(item.name)+'">'+h(item.name||"Untitled item")+'</span><b>'+amount+'</b></div>';
  }).join("");
}

const shortDate=date=>date.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});

export function invoiceProgress(record,clientView){
  const {state,studioSignature,clientSignature}=record;
  const missing=[!studioSignature&&"siteYeti",!clientSignature&&"client"].filter(Boolean);
  const side=clientView?"client":"studio";
  const canSign=state==="open"&&!record.planId&&!record.contractId&&!record[side+"Signature"];
  const ready=payable(record);
  const label=paymentLabel(record)||(state==="paid"?"Paid":state==="draft"?"Draft":ready?"Awaiting payment":
    "Awaiting "+missing.join(" & ")+" signature"+(missing.length===2?"s":""));
  return {label,canSign,ready,side};
}

export const paymentLabel=r=>paymentState(r)==="paid"&&r.stripeRefunded?"Partially refunded":
  ({processing:"Processing",action:"Authentication needed",failed:"Failed",refunded:"Refunded",disputed:"Disputed",
    returned:"Bank return",lost:"Dispute lost",void:"Waived"}[paymentState(r)]);

export function canRecordCash(row){
  return row.amount>0&&payable(row)&&!row.stripeLive&&!row.stripeTest&&["open","failed"].includes(paymentState(row));
}

export function checkoutLabel(session,row){
  return checkoutAction(session,row).replace(/^Pay now/,"Pay Now").replace(/^Check payment$/,"Check Payment");
}

export function invoiceCards({escapeText:h,price,btn,billingDay=businessDate(),payments,compact},list,clientView){
  const visible=clientView?list.filter(r=>r.state==="open"||r.state==="paid"):list;
  const cards=visible.map(record=>{
    const {invoice:i,state,id,paidAt}=record;
    const {label,canSign,ready}=invoiceProgress(record,clientView);
    const paid=state==="paid",draft=state==="draft";
    const late=isOverdue(record,billingDay);
    const status=paymentLabel(record)||(draft?"Draft":paid?"Paid":"Unpaid");
    const date=paid?paidAt?.toDate():i.due?new Date(i.due+"T12:00:00"):null;
    const cashPaid=paid&&paymentState(record)==="paid"&&record.settlement?.method==="Cash";
    const dateText=date?(cashPaid&&!compact?"":paid?"Paid ":late?"Overdue · ":"Due ")+shortDate(date):"";
    const billing=amounts(i);
    const money=n=>price(n,i.currency);
    if(compact){
      const detail=[i.number,dateText,state==="open"?label:""].filter(Boolean).join(" · ");
      return '<button class="recent-row" data-action="edit" data-id="'+h(id)+'" title="'+h(detail)+'">'+
        '<span><strong>'+h(i.client||"No client")+'</strong><small>'+h(detail)+'</small></span>'+
        '<span><strong>'+priceMarkup(money,billing.total,billing.originalTotal)+'</strong>'+
        '<span class="tag '+(late?"overdue":status==="Paid"?"paid":draft?"":"unpaid")+'">'+(late&&status==="Unpaid"?"Overdue":status)+'</span></span></button>';
    }
    const renewals=billing.cycles.map(c=>money(c.renewal)+"/"+c.unit+" thereafter").join(" · ");
    const renewalPrices=billing.cycles.map(c=>priceMarkup(money,c.renewal,c.originalRenewal,"/"+c.unit)+" thereafter").join(" · ");
    const action=clientView&&checkoutLabel(payments,record);
    const open=btn(draft?"Edit":canSign?"Sign":"View","edit",id,action?"":"primary");
    const next=draft?btn("Issue","issue",id):paid?btn("Mark Unpaid","reopen",id):
      ready?btn("Mark Paid","pay",id):btn("Edit","withdraw-invoice",id);
    const manage=clientView?(paid?btn("Receipt","bill-receipt",id):action?btn(action,"bill-review",id,"primary"):
      ready?btn("Payment Options","bill-review",id):""):
      record.stripeTest||record.stripeLive?btn("Billing","billing-client",record.clientId):
      (paymentLabel(record)?btn("Billing","billing-client",record.clientId):next)+
      (canRecordCash(record)?btn("Cash","pay-cash",id,"cash-payment"):"")+
      (record.planId||record.settlement&&record.settlement.status!=="open"?"":btn("Delete","delete",id,"danger"));
    const client=h(i.client||"No client");
    const count=i.items.length;
    return `<article class="offer-tile invoice-tile invoice-${state}" data-record="${h(id)}" aria-label="Invoice ${h(i.number)} · ${client} · ${status}">
      ${documentBanner("Invoice",i.number,h)}
      <div class="offer-meta"><span class="tag">${cashPaid?"Paid in Cash":status}</span><small class="${late?"danger":""}">${dateText}</small></div>
      <div class="invoice-party"><h4 title="${client}">${client}</h4><small>${count} ${count===1?"item":"items"}</small></div>
      <div class="offer-lines">${previewLines(i,billing.lines,money,h,2)}</div>
      <small class="billing-step">${state==="open"?label:renewalPrices}</small>
      <div class="offer-bottom" title="${h(renewals)}"><small>${paid?"Total Paid":billing.cycles.length?"First Bill":"Total"} · ${h(i.currency)}</small><strong>${(paid?paidPriceMarkup:priceMarkup)(money,billing.total,billing.originalTotal)}</strong></div>
      <div class="invoice-actions">${open}${manage}</div>
    </article>`;
  });
  if(compact)return cards.join("");
  return cards.length?'<div class="offer-grid invoice-grid">'+cards.join("")+'</div>':"";
}
