import {businessDate} from "./billing-core.js";
import {paidItems,renewalPlans} from "./invoice-items.js";
import {invoiceTerms} from "./test-payment-policy.js";
import {isDeepStrictEqual} from "node:util";
import {outcome} from "./stripe-outcomes.js";
import {mode} from "./stripe-mode.js";
import {assertOwner,now,requireThat} from "./stripe-consent.js";

export const paymentRef=(db,id)=>db.doc(mode(db).prefix+"Invoices/"+id);
export const stamp=db=>({by:mode(db).live?"stripe-live":"stripe-test",updated:now()});
export function checkIntent(pi,p,id,db){
  requireThat(pi.livemode===mode(db).live&&pi.id===p.intent&&pi.customer===p.customer&&
    pi.amount===p.amount&&pi.currency===p.currency&&pi.metadata.scope===mode(db).scope&&
    pi.metadata.invoiceId===id&&pi.metadata.clientId===p.clientId&&pi.metadata.instance===p.instance);
}

export function verifyBill(row,p,db){
  const terms=invoiceTerms(row);
  requireThat(row[mode(db).prefix]===true&&!row[mode(db).live?"stripeTest":"stripeLive"]&&row.clientId===p.clientId&&terms.amount===p.amount&&
    terms.currency===p.currency&&terms.due===p.due&&row.revision===p.revision);
}

// Reuse the exact line allocation and renewal tax rounding used for external
// payments. Initial purchases, schedules, ledger and receipt commit together.
function activate(tx,db,id,row,day){
  if(row.planId&&!row.first)return;
  const invoice=JSON.parse(row.snapshot);
  const writes=[];
  paidItems(id,invoice,day).forEach((item,i)=>{
    if(!item)return;
    if(row.planId){
      item.billing=row.cycle;
      if(row.step>1)item.details=("Billed every "+row.step+(row.cycle==="weekly"?" weeks. ":" months. ")+item.details).slice(0,4000);
    }
    writes.push([db.doc("clients/"+row.clientId+"/work/invoice_"+id+"_"+i),{...item,revision:1}]);
  });
  if(!row.planId){
    for(const entry of renewalPlans(id,invoice,row.clientId,day)){
      writes.push([db.doc("billPlans/"+entry.id),entry.plan]);
    }
  }
  for(const [ref,fields] of writes)tx.create(ref,{...fields,...stamp(db)});
}

function log(tx,db,id,p,action,amount,fee=0){
  tx.create(db.collection("billingLog").doc(),{target:id,clientId:p.clientId,action,amount,fee,
    currency:p.currency.toUpperCase(),reference:mode(db).label+" · "+(p.auto?"Autopay":"Manual")+" · "+p.intent,...stamp(db)});
}

// Both the webhook and recovery worker read the current Stripe object. No browser
// result, event snapshot or stale response can mark a bill paid or reopen it.
export async function syncPayment(ctx,id,event,inspect=false){
  const {db,stripe,actor,clientId}=ctx;
  const ref=paymentRef(db,id),invoice=db.doc("invoices/"+id);
  const before=await ref.get();
  const p=before.data();
  if(!p?.intent||event&&event.objectId!==p.intent)return;
  if(actor)requireThat(p.clientId===clientId);
  const pi=await stripe.paymentIntents.retrieve(p.intent,{expand:["latest_charge.balance_transaction"]});
  checkIntent(pi,p,id,db);
  const historical=p.settled||["paid","refunded","disputed"].includes(p.phase);
  const charge=pi.latest_charge|| (historical&&p.chargeId?
    await stripe.charges.retrieve(p.chargeId,{expand:["balance_transaction"]}):null);
  const bank=charge?.payment_method_details?.type==="us_bank_account";
  const returned=bank&&(charge.status==="failed"||!!charge.failure_code||!!charge.failure_balance_transaction||
    ["requires_payment_method","canceled"].includes(pi.status));
  let status="processing",settled;
  if(pi.status==="succeeded"||returned&&(historical||pi.amount_received===p.amount)){
    requireThat(charge?.id&&charge.livemode===mode(db).live&&charge.customer===p.customer&&
      charge.payment_intent===p.intent&&charge.amount===p.amount&&charge.currency===p.currency&&
      (!p.chargeId||p.chargeId===charge.id));
    if(!returned)requireThat(pi.amount_received===p.amount&&charge.paid===true&&charge.status==="succeeded");
    else requireThat(historical||pi.amount_received===p.amount);
    settled=await outcome(stripe,p,charge,returned,inspect||event?.inspect,mode(db).live);
    status=settled.status;
  }else if(pi.status==="requires_action")status="action";
  else if(["requires_payment_method","requires_confirmation","canceled"].includes(pi.status)){
    if(p.phase==="submitting"&&Date.now()-p.started<180000)return;
    requireThat(!pi.amount_received,"A payment with funds received requires review.");
    status="failed";
  }
  const balance=charge?.balance_transaction;
  const fee=balance?.currency===p.currency?balance.fee:0;
  const result=await db.runTransaction(async tx=>{
    const [current,bill,seen]=await tx.getAll(ref,invoice,...(event?[event.ref]:[]));
    if(seen?.exists)return;
    if(!current.updateTime.isEqual(before.updateTime))throw Error("Settlement changed");
    const row=bill.data();
    verifyBill(row,p,db);
    // Never reopen a historical receipt, even on a stale or ambiguous response.
    requireThat(row.state==="paid"?!!settled:row.state==="open"&&!p.settled);
    if(actor)assertOwner((await tx.get(db.doc("clients/"+clientId))).data(),actor);
    if(event)tx.create(event.ref,{updated:now()});
    const first=!!settled&&row.state!=="paid";
    const feeDue=settled&&!p.feeRecorded&&Number.isSafeInteger(fee)&&fee>0;
    const watch=settled?(!balance||settled.pending):["processing","action"].includes(status);
    if(feeDue&&!first)log(tx,db,id,p,"fee",p.amount,fee);
    const bookkeeping={feeRecorded:!!(feeDue||p.feeRecorded),watch};
    if(!first&&status===p.phase&&(settled||pi.status!=="canceled")&&
      isDeepStrictEqual(settled?.snapshot,p.outcome)){
      if(feeDue||watch!==p.watch)tx.update(ref,bookkeeping);
      return status;
    }
    if(first){
      if(settled.refunded+settled.reversed<p.amount)activate(tx,db,id,row,row.period||businessDate());
      log(tx,db,id,p,"paid",p.amount,feeDue?fee:0);
    }
    if(settled){
      const refund=settled.refunded-(p.refunded||0),loss=settled.reversed-(p.reversed||0);
      if(refund)log(tx,db,id,p,"refunded",refund);
      if(loss)log(tx,db,id,p,settled.snapshot.returnedAt?"returned":"lost",loss);
      if(settled.disputed&&settled.disputed!==p.disputed)log(tx,db,id,p,"disputed",settled.disputed);
      if(p.phase==="disputed"&&!settled.disputed&&!loss)log(tx,db,id,p,"resolved",p.disputed||p.amount);
    }else if(status!==p.phase)log(tx,db,id,p,status,p.amount);
    const method=mode(db).label+" · "+(bank?"ACH":"Card");
    const revision=row.revision+1;
    tx.update(invoice,{revision,...stamp(db),state:settled?"paid":"open",
      ...(first?{paidAt:now()}:{}),
      ...(settled?{stripeRefunded:settled.refunded,stripeReversed:settled.reversed,
        stripeDisputed:settled.disputed,stripeAdjustments:settled.adjustments}:{}),
      settlement:{status,method:settled?method:mode(db).label,changed:now()}});
    tx.update(ref,{revision,phase:status,...bookkeeping,
      ...(settled?{settled:true,chargeId:charge.id,outcome:settled.snapshot,refunded:settled.refunded,
        reversed:settled.reversed,disputed:settled.disputed}:{}),
      ...(!settled&&pi.status==="canceled"?{intent:null,instance:null}:{}),updated:now()});
    return status;
  });
  const inline=result==="action"&&actor?.uid&&actor.uid===p.actorUid&&pi.next_action?.type==="use_stripe_sdk";
  return {status:result||status,...(inline?{clientSecret:pi.client_secret}:{})};
}

// Only the original actor may abandon an outstanding challenge. A timeout
// or a concurrent success leaves the bill locked until a fresh retrieval.
export async function cancelAction(ctx,id,revision){
  const {db,stripe,actor,clientId}=ctx;
  const ref=paymentRef(db,id);
  const p=(await ref.get()).data();
  requireThat(p?.phase==="action"&&!p.settled&&p.attempt&&p.actorUid===actor.uid&&p.clientId===clientId&&p.revision===revision);
  const pi=await stripe.paymentIntents.retrieve(p.intent);
  checkIntent(pi,p,id,db);
  if(pi.status==="requires_action"){
    requireThat(pi.amount_received===0);
    const [link,bill,client]=await db.getAll(ref,db.doc("invoices/"+id),db.doc("clients/"+clientId));
    assertOwner(client.data(),actor);
    verifyBill(bill.data(),p,db);
    requireThat(link.data()?.attempt===p.attempt&&link.data().phase==="action"&&bill.data().state==="open");
    await stripe.paymentIntents.cancel(pi.id,{}, {idempotencyKey:"sy-cancel-"+p.attempt});
  }
  return syncPayment(ctx,id);
}

// A timeout during creation cannot charge an unconfirmed intent. After the
// lease expires allow a manual retry with the original creation key.
export async function recover(ctx,id){
  const {db}=ctx;
  const ref=paymentRef(db,id);
  const snap=await ref.get();
  const p=snap.data();
  if(!p||!p.intent&&p.phase!=="submitting")return;
  if(p.intent)return syncPayment(ctx,id,null,true);
  if(Date.now()-p.started<180000)return;
  await ctx.db.runTransaction(async tx=>{
    const invoice=ctx.db.doc("invoices/"+id);
    const [current,bill]=await tx.getAll(ref,invoice);
    if(!snap.updateTime.isEqual(current.updateTime))return;
    const row=bill.data();
    verifyBill(row,p,db);
    const revision=p.revision+1;
    tx.update(ref,{phase:"failed",watch:false,revision});
    tx.update(invoice,{revision,...stamp(db),settlement:{status:"failed",method:mode(db).label,changed:now()}});
  });
}
