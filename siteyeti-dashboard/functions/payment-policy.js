// Shared invoice, consent and collection policy. Values are integer minor units.
import {amounts} from "./amounts.js";
import {paidItems} from "./invoice-items.js";
import {cadence,charge,following,outstanding,payable,paymentState} from "./billing-core.js";

const currencies=["USD","CAD","GBP","EUR","AUD","NZD","INR","ZAR","PHP","SGD"];
export const supported=(amount,currency)=>currencies.includes(currency)&&Number.isSafeInteger(amount)&&amount>0&&amount<=99999999;
export const methods=currency=>currency==="USD"?["card","us_bank_account"]:["card"];

// Both invoice cards and Billing use this label. Eligibility is independently
// checked against the stored invoice inside the payment transaction.
export function checkoutAction(session,row){
  if(!session||!outstanding(row)||!supported(row.amount,row.invoice.currency))return "";
  const live=session.live===true;
  if(row[live?"stripeTest":"stripeLive"])return "";
  const linked=row[live?"stripeLive":"stripeTest"];
  const state=paymentState(row);
  if(state==="processing"||state==="action"){
    if(!linked)return "";
    return state==="action"&&(!live||session.manual)?"Authenticate":"Check payment";
  }
  if(live&&(!session.manual||row.settlement&&!(linked&&state==="failed")))return "";
  return live?"Pay now":"Pay now · Test";
}

export function invoiceTerms(row){
  const invoice=JSON.parse(row.snapshot);
  const {total,lines,tax}=amounts(invoice);
  if(!supported(total,invoice.currency)||invoice.items.length>180||tax<0||
    lines.some(item=>!Number.isSafeInteger(item.net)||item.net<0))throw Error("Unsupported invoice");
  // A successful charge must always be representable in the client profile.
  paidItems("preview",invoice,invoice.due||"");
  return {amount:total,currency:invoice.currency.toLowerCase(),due:invoice.due||""};
}

export function matchesProfile(c,actor){
  if(!c?.active||!actor?.uid)return false;
  if(actor.provider==="google.com")return !!actor.email&&actor.email===c.email;
  return actor.provider==="password"&&actor.uid===c.passwordUid;
}

export function eligible(p){
  return p?.state==="active"&&p.allowAuto===true&&p.cycle!=="once"&&p.next&&
    supported(charge(p),p.currency)&&supported(p.cents+p.tax,p.currency);
}

export function consentText(p,live=false){
  const money=cents=>p.currency+" "+(cents/100).toFixed(2);
  return (live?"I authorize VGDev LLC (siteYeti) to save this payment method and charge it for ":
    "Test only. I authorize VGDev LLC (siteYeti) to save this test payment method and charge it for ")+
    p.name+" on each invoice due date (New York time). "+cadence(p)+" starting "+p.next+
    " at "+money(charge(p))+", then "+money(p.cents+p.tax)+" per period"+
    (p.end?" through "+p.end:" until canceled")+
    ". Already issued bills are excluded. Paying early skips the automatic charge. I can turn this off in Billing → Payment Methods before a payment starts.";
}

export function terms(p){
  const {clientId,name,cycle,step,currency,anchor,cents,tax,next,discount,end,source}=p;
  return {clientId,name,cycle,step,currency,anchor,cents,tax,next,discount,end,source};
}

export function sameAgreement(p,t){
  return !!p&&!!t&&["clientId","name","cycle","step","currency","anchor","cents","tax","end","source"].every(k=>p[k]===t[k]);
}

function agreedCharge(t,date){
  if(!date||!t.next||date<t.next||t.end&&date>t.end)return;
  let period=t.next;
  for(let i=0;i<6000&&period&&period<date;i++)period=following(t,period);
  if(period===date)return date===t.next?charge(t):t.cents+t.tax;
}

export function authorizedNext(p,a,owner){
  return !!owner&&a?.owner===owner&&a.status==="active"&&eligible(p)&&sameAgreement(p,a.terms)&&
    agreedCharge(a.terms,p.next)===charge(p);
}

// Never collect arrears, pre-existing bills, changed terms or an unapproved interval.
export function canCollect(r,p,a,today){
  if(!r||!p||a?.status!=="active"||!p.allowAuto||!sameAgreement(p,a.terms)||
    !["active","ended"].includes(p.state)||!payable(r)||r.settlement||r.stripeTest||r.stripeLive||
    !r.planId||r.period!==today||r.clientId!==p.clientId||r.cycle!==p.cycle||r.step!==p.step||
    r.period<a.terms.next||r.period>p.last||!r.updated||!a.accepted||r.updated.toMillis()<a.accepted.toMillis())return false;
  const bill=invoiceTerms(r);
  const expected=agreedCharge(a.terms,today);
  return bill.due===today&&bill.currency===p.currency.toLowerCase()&&bill.amount===expected;
}
