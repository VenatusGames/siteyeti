import {createHash} from "node:crypto";
import {FieldPath,getFirestore} from "firebase-admin/firestore";
import {getAuth} from "firebase-admin/auth";
import {onCall,onRequest,HttpsError} from "firebase-functions/v2/https";
import {onSchedule} from "firebase-functions/v2/scheduler";
import {businessDate} from "./billing-core.js";
import {runBilling} from "./billing-jobs.js";
import {mode} from "./stripe-mode.js";
import {actorFor,assertOwner,enroll,revoke,syncSetup,requireThat} from "./stripe-consent.js";
import {pay} from "./stripe-payment.js";
import {cancelAction,paymentRef,recover,syncPayment} from "./stripe-settlement.js";

const local=/^(127\.0\.0\.1|localhost):[0-9]+$/;
const origin=/^https?:\/\/(127\.0\.0\.1|localhost)(:[0-9]+)?$/;
const validId=value=>typeof value==="string"&&/^[a-zA-Z0-9_-]{1,140}$/.test(value);
const region="us-central1";

export function localOnly(env){
  return env.FUNCTIONS_EMULATOR==="true"&&env.GCLOUD_PROJECT==="demo-siteyeti"&&
    local.test(env.FIRESTORE_EMULATOR_HOST)&&local.test(env.FIREBASE_AUTH_EMULATOR_HOST);
}

export async function enabled(actor){
  const account=await getAuth().getUser(actor.uid);
  return !account.disabled&&account.uid===actor.uid&&
    (actor.provider==="password"||actor.provider==="google.com"&&account.emailVerified&&account.email===actor.email);
}

async function sandbox(){
  const env=process.env;
  requireThat(localOnly(env),"Use the local Firebase emulators.");
  const db=getFirestore();
  requireThat(db.projectId==="demo-siteyeti");
  const secret=env.STRIPE_TEST_SECRET_KEY;
  requireThat(/^sk_test_[A-Za-z0-9]+$/.test(secret)&&/^pk_test_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_PUBLISHABLE_KEY),
    "Stripe sandbox is not configured.");
  const {default:Stripe}=await import("stripe");
  return {db,enabled,stripe:new Stripe(secret,{maxNetworkRetries:1,timeout:15000,telemetry:false})};
}

export const stripeSandbox=onCall({region,cors:origin,timeoutSeconds:90},async request=>{
  if(!request.auth)throw new HttpsError("unauthenticated","Sign in to the client portal.");
  try{
    requireThat(origin.test(request.rawRequest.get("origin")));
    const {db,stripe}=await sandbox();
    const input=request.data||{},clientId=input.clientId;
    const actor=actorFor(request.auth);
    requireThat(typeof clientId==="string"&&/^[a-zA-Z0-9]{20}$/.test(clientId));
    requireThat(await enabled(actor));
    assertOwner((await db.doc("clients/"+clientId).get()).data(),actor);
    const ctx={db,stripe,actor,clientId};
    if(input.op==="config")return {key:process.env.STRIPE_TEST_PUBLISHABLE_KEY};
    const id=input.id;
    requireThat(validId(id));
    switch(input.op){
      case "pay":
        requireThat(typeof input.token==="string"&&/^ctoken_[a-zA-Z0-9]{1,200}$/.test(input.token));
        return await pay(ctx,input)||{status:"processing"};
      case "cancelAction":return await cancelAction(ctx,id,input.revision);
      case "refresh":{
        const [bill,link]=await db.getAll(db.doc("invoices/"+id),paymentRef(db,id));
        requireThat(bill.data()?.clientId===clientId&&link.data()?.clientId===clientId);
        return await recover(ctx,id)||{status:"processing"};
      }
      case "enroll":return await enroll(ctx,input);
      case "revoke":return await revoke(ctx,id);
      case "refreshSetup":{
        requireThat((await db.doc("stripeTestConsents/"+id).get()).data()?.clientId===clientId);
        await syncSetup(ctx,id);
        return {status:"checked"};
      }
      default:throw new HttpsError("invalid-argument","Unknown billing operation.");
    }
  }catch(error){
    if(error instanceof HttpsError)throw error;
    throw new HttpsError("unavailable","Could not verify the test payment. Check Billing before retrying.");
  }
});

export async function applyEvent(ctx,event){
  const {live,prefix,scope}=mode(ctx.db);
  if(event.livemode!==live||!validId(event.id)||event.account)return;
  const object=event.data.object;
  // Refunds may omit livemode. A signed test event is only a hint to
  // re-fetch the locally mapped test intent and its own charge history.
  if(!object||object.livemode!==live&&!(event.type.startsWith("refund.")&&object.livemode===undefined))return;
  const ref=ctx.db.doc(prefix+"Events/"+event.id);
  if((await ref.get()).exists)return;
  if(event.type.startsWith("setup_intent.")){
    const id=object.metadata?.planId;
    if(object.metadata?.scope===scope&&validId(id))
      await syncSetup(ctx,id,{ref,objectId:object.id});
    return;
  }
  if(event.type.startsWith("charge.")||event.type.startsWith("refund.")){
    // A sandbox may be shared. Don't fetch an unrelated app's charge or intent.
    const intent=object.payment_intent,charge=object.charge||object.id;
    if(!validId(intent)&&!validId(charge))return;
    const links=await ctx.db.collection(mode(ctx.db).prefix+"Invoices").where(validId(intent)?"intent":"chargeId",
      "==",validId(intent)?intent:charge).limit(2).get();
    if(links.docs.length===1){
      const link=links.docs[0];
      await syncPayment(ctx,link.id,{ref,objectId:link.data().intent,inspect:true});
    }
    return;
  }
  const id=object.metadata?.invoiceId;
  if(!event.type.startsWith("payment_intent.")||object.metadata?.scope!==scope||!validId(id))return;
  await syncPayment(ctx,id,{ref,objectId:object.id,inspect:true});
}

export const stripeTestWebhook=onRequest({region},async(req,res)=>{
  if(req.method!=="POST"||!localOnly(process.env))return res.sendStatus(404);
  const secret=process.env.STRIPE_TEST_WEBHOOK_SECRET;
  if(!secret?.startsWith("whsec_"))return res.sendStatus(503);
  let ctx,event;
  try{ctx=await sandbox();}catch{return res.sendStatus(503);}
  try{
    event=ctx.stripe.webhooks.constructEvent(req.rawBody,req.get("stripe-signature"),secret);
    if(event.livemode!==false)return res.sendStatus(400);
  }catch{return res.sendStatus(400);}
  try{await applyEvent(ctx,event);res.sendStatus(200);}
  catch{res.sendStatus(500);}
});

// Emit only fixed categories and a reproducible local document fingerprint.
// Never forward exception text, provider payloads, codes or raw identifiers.
const reasons=new Map([
  ["Incomplete Stripe history. Manual review required.","incomplete-history"],
  ["Dispute prevention or appeal requires manual review.","dispute-review"],
  ["Conflicting bank return adjustments require manual review.","return-conflict"],
  ["A payment with funds received requires review.","funds-review"],
  ["Settlement changed","concurrent-change"]
]);
function reportFailure(operation,collection,id,error){
  const record=createHash("sha256").update(collection+"/"+id).digest("hex").slice(0,24);
  const reason=reasons.get(error?.message)||
    (error instanceof HttpsError?"validation-failed":
      ["StripeConnectionError","StripeRateLimitError","StripeAPIError"].includes(error?.type)?
        "provider-unavailable":"unclassified-failure");
  console.warn({operation,record,reason});
}

// Read-only at Stripe. Sweep the full history (including legacy watch=false)
// alongside high-priority queues. Advance past failures and retry next lap.
export async function reconcile(ctx){
  const {db}=ctx,links=db.collection(mode(ctx.db).prefix+"Invoices");
  const deadline=Date.now()+300000,limit=4,seen=new Set();
  const lanes=[
    ["history",links,recover],
    ["watch",links.where("watch","==",true),recover],
    ["setup",db.collection(mode(db).prefix+"Consents").where("status","==","pending"),syncSetup]
  ];
  let failures=0;
  const queues=[];
  for(const [name,source,fn] of lanes){
    const cursor=db.doc(mode(db).prefix+"Cursors/"+name);
    const {last,end}=(await cursor.get()).data()||{};
    // Freeze the upper bound for this lap so appended documents cannot
    // postpone the next visit to the oldest records indefinitely.
    const through=last&&end||(await source.orderBy(FieldPath.documentId(),"desc").limit(1).get()).docs[0]?.id;
    if(!through)continue;
    const query=source.orderBy(FieldPath.documentId());
    const {docs}=await (last?query.startAfter(last):query).endAt(through).limit(limit).get();
    if(!docs.length&&last)await cursor.set({last:""});
    queues.push({docs,fn,cursor,through});
  }
  for(let i=0;i<limit;i++)for(const {docs,fn,cursor,through} of queues){
    const row=docs[i];
    if(!row||Date.now()>=deadline)continue;
    if(fn!==recover||!seen.has(row.id)){
      if(fn===recover)seen.add(row.id);
      try{await fn(ctx,row.id);}catch(error){
        failures++;
        if(fn===recover)reportFailure("payment-recovery",mode(db).prefix+"Invoices",row.id,error);
        else reportFailure("setup-recovery",mode(db).prefix+"Consents",row.id,error);
      }
    }
    const done=row.id===through||i===docs.length-1&&docs.length<limit;
    await cursor.set(done?{last:""}:{last:row.id,end:through});
  }
  if(failures)throw Error("Test reconciliation incomplete. Review the next sweep.");
}

// Production already has its own invoice issuer. Never run it twice.
export async function cycle(ctx){
  const {db}=ctx;
  const today=businessDate();
  const failures=[];
  const attempt=async(fn,invoiceId)=>{
    try{await fn();}catch(error){
      failures.push(true);
      if(invoiceId)reportFailure("scheduled-payment","invoices",invoiceId,error);
    }
  };
  if(!mode(db).live)await attempt(()=>runBilling(db,today));
  await attempt(()=>reconcile(ctx));
  if(mode(db).live&&!ctx.autopay){
    if(failures.length)throw Error("Payment recovery incomplete.");
    return;
  }
  const due=await db.collection("invoices").where("period","==",today).get();
  for(const row of due.docs){
    const r=row.data();
    if(!r.planId||r.state!=="open"||r.stripeTest||r.stripeLive||r.settlement)continue;
    await attempt(()=>pay({...ctx,clientId:r.clientId},{id:row.id}),row.id);
  }
  if(failures.length)throw Error("Some payments need reconciliation.");
}
export const stripeTestCycle=onSchedule({region,schedule:"every 15 minutes",timeZone:"America/New_York",
  maxInstances:1,timeoutSeconds:540},async()=>{
  if(localOnly(process.env))await cycle(await sandbox());
});
