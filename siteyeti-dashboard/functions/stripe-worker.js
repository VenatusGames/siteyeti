import {createHash} from "node:crypto";
import {FieldPath} from "firebase-admin/firestore";
import {getAuth} from "firebase-admin/auth";
import {HttpsError} from "firebase-functions/v2/https";
import {businessDate} from "./billing-core.js";
import {runBilling} from "./billing-jobs.js";
import {mode} from "./stripe-mode.js";
import {syncSetup} from "./stripe-consent.js";
import {pay} from "./stripe-payment.js";
import {recover,syncPayment} from "./stripe-settlement.js";

export const validId=value=>typeof value==="string"&&/^[a-zA-Z0-9_-]{1,140}$/.test(value);

export async function enabled(actor){
  const account=await getAuth().getUser(actor.uid);
  return !account.disabled&&account.uid===actor.uid&&
    (actor.provider==="password"||actor.provider==="google.com"&&account.emailVerified&&account.email===actor.email);
}

export async function applyEvent(ctx,event){
  const {live,prefix,scope}=mode(ctx.db);
  if(event.livemode!==live||!validId(event.id)||event.account||event.context)return;
  const object=event.data.object;
  // Refunds may omit livemode. A verified event is only a hint to
  // re-fetch the mapped intent and its own charge history.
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
    // The account may be shared. Ignore other applications' charges and intents.
    const intent=object.payment_intent,charge=object.charge||object.id;
    if(!validId(intent)&&!validId(charge))return;
    const links=await ctx.db.collection(prefix+"Invoices").where(validId(intent)?"intent":"chargeId",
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
  // An idle store has no checkpoints. One bounded query avoids three
  // missing-document reads without caching progress between invocations.
  const cursors=db.collection(mode(db).prefix+"Cursors");
  const checkpoints=await cursors.where(FieldPath.documentId(),"in",lanes.map(([name])=>name)).limit(lanes.length).get();
  const positions=new Map(checkpoints.docs.map(doc=>[doc.id,doc.data()]));
  for(const [name,source,fn] of lanes){
    const cursor=cursors.doc(name);
    const {last,end}=positions.get(name)||{};
    let query=source.orderBy(FieldPath.documentId());
    if(last)query=query.startAfter(last);
    if(last&&end)query=query.endAt(end);
    const {docs}=await query.limit(limit).get();
    if(!docs.length){
      if(last)await cursor.set({last:""});
      continue;
    }
    // A short page already includes the last row. For a full first page
    // freeze a ceiling so new arrivals can't keep extending this lap.
    let through=last&&end;
    if(!through&&docs.length===limit){
      through=(await source.orderBy(FieldPath.documentId(),"desc").limit(1).get()).docs[0]?.id;
    }
    queues.push({docs,fn,cursor,through:through||docs.at(-1).id,last});
  }
  for(let i=0;i<limit;i++)for(const {docs,fn,cursor,through,last} of queues){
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
    if(!done||last||i>0)await cursor.set(done?{last:""}:{last:row.id,end:through});
  }
  if(failures)throw Error("Payment reconciliation incomplete. Review the next sweep.");
}

// Daily issuance is independent of an open admin browser. Overlapping scheduler
// deliveries share a lease. Each individual plan still uses a transactional ID.
export async function issueScheduled(ctx,today){
  const {db}=ctx;
  if(!mode(db).live)return runBilling(db,today);
  if(ctx.manual!==true)return;
  const ref=db.doc("stripeLiveCursors/issuance");
  const lease=await db.runTransaction(async tx=>{
    const prior=(await tx.get(ref)).data();
    const now=Date.now();
    if(prior?.day>=today||prior?.until>now)return;
    const until=now+10*60*1000;
    tx.set(ref,{until},{merge:true});
    return until;
  });
  if(!lease)return;
  // On failure the next tick can retry after expiry. Never clear a newer lease.
  await runBilling(db,today);
  await db.runTransaction(async tx=>{
    if((await tx.get(ref)).data()?.until===lease)tx.set(ref,{day:today});
  });
}

export async function cycle(ctx){
  const {db}=ctx;
  const today=businessDate();
  const failures=[];
  const attempt=async(operation,fn,invoiceId)=>{
    try{await fn();}catch(error){
      failures.push(true);
      if(invoiceId)reportFailure(operation,"invoices",invoiceId,error);
      else{
        const reason=error.code===9&&/requires an index/i.test(error.message)?"missing-index":
          error.code===7?"permission-denied":"incomplete";
        console.warn({operation,reason});
      }
    }
  };
  await attempt("invoice-issuance",()=>issueScheduled(ctx,today));
  await attempt("payment-reconciliation",()=>reconcile(ctx));
  if(mode(db).live&&(!ctx.manual||!ctx.autopay)){
    if(failures.length)throw Error("Invoice issuance or payment recovery incomplete.");
    return;
  }
  const due=await db.collection("invoices").where("period","==",today).get();
  for(const row of due.docs){
    const r=row.data();
    if(!r.planId||r.state!=="open"||r.stripeTest||r.stripeLive||r.settlement)continue;
    await attempt("scheduled-payment",()=>pay({...ctx,clientId:r.clientId},{id:row.id}),row.id);
  }
  if(failures.length)throw Error("Some payments need reconciliation.");
}
