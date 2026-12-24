import {randomUUID,createHash} from "node:crypto";
import {businessDate,payable} from "./billing-core.js";
import {invoiceTerms,canCollectAll,matchesProfile} from "./payment-policy.js";
import {billServices} from "./group-billing.js";
import {mode} from "./stripe-mode.js";
import {now,assertOwner,customerFor,requireThat,optionsFor} from "./stripe-consent.js";
import {checkIntent,paymentRef,stamp,syncPayment,verifyBill} from "./stripe-settlement.js";

async function authority(tx,ctx,row,version){
  const {db,clientId,actor}=ctx;
  const client=(await tx.get(db.doc("clients/"+clientId))).data();
  if(actor){
    assertOwner(client,actor);
    return;
  }
  if(!row.planId)return;
  const services=billServices(row);
  const refs=await tx.getAll(...services.map(s=>db.doc("billPlans/"+s.id)),
    ...services.map(s=>db.doc(mode(db).prefix+"Consents/"+s.id)));
  const plans=refs.slice(0,services.length).map(s=>s.data());
  const approvals=refs.slice(services.length).map(s=>s.data());
  const a=approvals[0];
  if(!a?.method||!a.customer||!version||approvals.some(c=>!c||c.clientId!==clientId||c.version!==version||
    c.actor?.uid!==a.actor?.uid||!matchesProfile(client,c.actor)||c.method!==a.method||c.customer!==a.customer)||
    !canCollectAll(row,plans,approvals,businessDate()))return;
  return a;
}

// Both paths reserve exactly one attempt against the same immutable bill before
// talking to Stripe. Even a timeout after a successful confirmation cannot
// create another PaymentIntent for this invoice.
async function reserve(ctx,input,customer){
  const {db,clientId,actor}=ctx;
  const id=input.id,invoice=db.doc("invoices/"+id),ref=paymentRef(db,id);
  return db.runTransaction(async tx=>{
    const [bill,mapping]=await tx.getAll(invoice,ref);
    const row=bill.data(),prior=mapping.data();
    requireThat(!row?.[mode(db).live?"stripeTest":"stripeLive"]&&
      (!row?.[mode(db).prefix]||!!prior)&&(!mode(db).live||!!prior||!row?.settlement));
    if(!actor&&(!row||prior||row.clientId!==clientId||!payable(row)))return;
    requireThat(row?.clientId===clientId&&payable(row)&&(!prior||prior.phase==="failed"),
      "Payment is pending or the invoice has changed. Refresh Billing.");
    const a=await authority(tx,ctx,row,ctx.authorizedVersion);
    if(!actor&&!a)return;
    const terms=invoiceTerms(row);
    if(actor)requireThat(row.revision===input.revision);
    if(prior){
      verifyBill(row,prior,db);
      requireThat(customer===prior.customer);
      requireThat(!prior.instance||prior.actorUid===actor.uid,"Previous attempt requires review.");
    }
    if(actor){
      const key=createHash("sha256").update(input.token).digest("hex");
      const used=db.doc(mode(db).prefix+"Submissions/"+key);
      requireThat(!(await tx.get(used)).exists,"Use a fresh payment form.");
      tx.create(used,{updated:now()});
    }
    const entry={...terms,clientId,customer:customer||a.customer,revision:row.revision+1,
      instance:prior?.instance||randomUUID(),intent:prior?.intent||null,
      actorUid:(actor||a.actor).uid,auto:!actor,version:a?.version||"",attempt:randomUUID(),started:Date.now(),
      phase:"submitting",watch:true,updated:now()};
    tx.set(ref,entry);
    tx.update(invoice,{[mode(db).prefix]:true,revision:entry.revision,...stamp(db),
      settlement:{status:"processing",method:mode(db).label,changed:now()}});
    return entry;
  });
}

export async function pay(ctx,input){
  const {db,stripe,clientId,actor}=ctx;
  if(mode(db).live)requireThat(actor?ctx.manual===true:ctx.autopay===true);
  const {id}=input;
  if(actor){
    const bill=(await db.doc("invoices/"+id).get()).data();
    requireThat(bill?.clientId===clientId&&payable(bill)&&bill.revision===input.revision);
  }else{
    const bill=(await db.doc("invoices/"+id).get()).data();
    if(!bill?.planId||bill.clientId!==clientId||id!==bill.planId+"_"+bill.period)return;
    const a=(await db.doc(mode(db).prefix+"Consents/"+bill.planId).get()).data();
    if(a?.status!=="active"||!await ctx.enabled(a.actor))return;
    ctx={...ctx,authorizedVersion:a.version};
  }
  const p=await reserve(ctx,input,actor?await customerFor(ctx):null);
  if(!p)return;
  const ref=paymentRef(db,id);
  const pi=p.intent?await stripe.paymentIntents.retrieve(p.intent):
    await stripe.paymentIntents.create({amount:p.amount,currency:p.currency,customer:p.customer,
      ...optionsFor(p.currency.toUpperCase()),metadata:{scope:mode(db).scope,clientId,invoiceId:id,instance:p.instance}},
      {idempotencyKey:"sy-intent-"+p.instance});
  p.intent=pi.id;
  checkIntent(pi,p,id,db);
  const result=await db.runTransaction(async tx=>{
    const invoice=db.doc("invoices/"+id);
    const [current,bill]=await tx.getAll(ref,invoice);
    const row=bill.data();
    requireThat(current.data()?.attempt===p.attempt&&current.data()?.phase==="submitting");
    verifyBill(row,p,db);
    // Re-check current ownership, price, plan and opt-in at the point of
    // dispatch. Revocation committed first cancels this attempt.
    const a=await authority(tx,ctx,{...row,settlement:null,[mode(db).prefix]:false},p.version);
    if(!actor&&(!a||a.customer!==p.customer)){
      tx.update(ref,{intent:pi.id,phase:"failed",revision:p.revision+1,watch:false});
      tx.update(invoice,{revision:p.revision+1,...stamp(db),settlement:{status:mode(db).live?"failed":"open",method:"",changed:now()}});
      return;
    }
    tx.update(ref,{intent:pi.id,updated:now()});
    return actor?{confirmation_token:input.token,use_stripe_sdk:true}:{payment_method:a.method,off_session:true};
  });
  if(!result)return;
  if(["requires_payment_method","requires_confirmation"].includes(pi.status)){
    try{
      await stripe.paymentIntents.confirm(pi.id,result,{idempotencyKey:"sy-confirm-"+p.attempt});
    }catch(error){
      // Never pass Stripe error objects, payment details or secrets to clients.
      // Unknown outcomes stay locked until the reconciliation worker checks.
      if(error.type!=="StripeCardError"&&error.type!=="StripeInvalidRequestError")throw error;
      await db.runTransaction(async tx=>{
        const active=(await tx.get(ref)).data();
        if(active.attempt===p.attempt&&active.phase==="submitting")tx.update(ref,{phase:"checking"});
      });
    }
  }
  return syncPayment(ctx,id);
}
