import {requireThat} from "./stripe-consent.js";

const closed=["won","lost","warning_closed"];
const pending=["needs_response","under_review","warning_needs_response","warning_under_review"];
// These may have different financial effects from a win, loss or initial
// review. No inferred outcome or reversal without verified API semantics.
const reviewOnly=["prevented","appeal_needs_response","appeal_under_review"];
const validTime=n=>Number.isSafeInteger(n)&&n>0&&n<253402300800;

// Never apply a partial list. Rows are private, keyed by provider ID, and
// sorted so that reordering a list cannot generate a second ledger entry.
async function list(api,charge,p,states,live,isRefund=false){
  const page=await api.list({charge:charge.id,limit:100});
  requireThat(page.has_more===false&&Array.isArray(page.data)&&page.data.length<=100,
    "Incomplete Stripe history. Manual review required.");
  const ids=new Set();
  return page.data.map(item=>{
    requireThat(!reviewOnly.includes(item.status),"Dispute prevention or appeal requires manual review.");
    requireThat(typeof item.id==="string"&&item.id&&!ids.has(item.id)&&
      (item.livemode===live||item.livemode===undefined&&isRefund)&&
      item.charge===charge.id&&(item.payment_intent==null||item.payment_intent===p.intent)&&
      item.currency===p.currency&&Number.isSafeInteger(item.amount)&&item.amount>0&&item.amount<=p.amount&&
      validTime(item.created)&&states.includes(item.status));
    ids.add(item.id);
    return {id:item.id,status:item.status,amount:item.amount,created:item.created};
  }).sort((a,b)=>a.id.localeCompare(b.id));
}

export async function outcome(stripe,p,charge,returned,inspect,live=false){
  const previous=p.outcome;
  const observed=Math.floor(Date.now()/1000);
  const refunds=inspect||charge.amount_refunded||previous?.refunds.length||p.refunded?
    await list(stripe.refunds,charge,p,["succeeded","failed","canceled","pending","requires_action"],live,true):[];
  const disputes=inspect||charge.disputed||previous?.disputes.length||p.phase==="disputed"?
    await list(stripe.disputes,charge,p,[...closed,...pending],live):[];
  // A stale or incomplete read must never erase a posted adjustment or
  // reopen a closed dispute. Escalate conflicting final outcomes for review.
  for(const [prior,current,final] of [[previous?.refunds,refunds,["succeeded","failed","canceled"]],
    [previous?.disputes,disputes,closed]]){
    for(const old of prior||[]){
      const next=current.find(r=>r.id===old.id);
      requireThat(next&&next.amount===old.amount&&next.created===old.created&&
        (!final.includes(old.status)||next.status===old.status));
    }
  }
  const adjustments=[];
  let refunded=0,disputed=0,lost=0;
  for(const r of refunds)if(r.status==="succeeded"){
    refunded+=r.amount;
    adjustments.push({kind:"refund",amount:r.amount,at:r.created});
  }
  const inFlight=refunds.filter(r=>["pending","requires_action"].includes(r.status)).reduce((s,r)=>s+r.amount,0);
  requireThat(Number.isSafeInteger(charge.amount_refunded)&&charge.amount_refunded>=refunded&&
    charge.amount_refunded<=refunded+inFlight&&refunded+inFlight<=p.amount&&
    refunded>=(p.refunded||0)&&(!(charge.disputed||p.phase==="disputed")||disputes.length));
  for(const d of disputes){
    if(pending.includes(d.status))disputed+=d.amount;
    if(d.status==="lost"){
      d.observed=previous?.disputes.find(r=>r.id===d.id)?.observed||previous?.returnedAt||observed;
      lost+=d.amount;
      adjustments.push({kind:"loss",amount:d.amount,at:d.observed});
    }
  }
  requireThat(refunded+lost+disputed<=p.amount);
  // A bank return and a lost dispute can describe the same principal.
  // Never deduct more than remains after explicit refunds and losses.
  const returnedAt=previous?.returnedAt||(returned?observed:0);
  // A refund after a posted full return would need a reclassification,
  // not another deduction. Keep the prior posting until reviewed.
  if(previous?.returnedAt){
    // Amount and creation time were checked above. Only previously observed,
    // unchanged open disputes may coexist with an already posted return.
    const sameOpen=disputes.every(d=>!pending.includes(d.status)||
      previous.disputes.some(old=>old.id===d.id&&old.status===d.status));
    requireThat(refunded===p.refunded&&lost<=p.reversed&&sameOpen,
      "Conflicting bank return adjustments require manual review.");
  }
  const remaining=p.amount-refunded-lost;
  if(returnedAt&&remaining)adjustments.push({kind:"return",amount:remaining,at:returnedAt});
  const reversed=lost+(returnedAt?remaining:0);
  const status=returnedAt?"returned":disputed?"disputed":lost?"lost":refunded===p.amount?"refunded":"paid";
  return {status,refunded,reversed,disputed,adjustments:adjustments.sort((a,b)=>a.at-b.at),
    snapshot:{refunds,disputes,returnedAt},pending:!!(inFlight||disputed)};
}
