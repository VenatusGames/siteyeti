import {memory} from "./offline-fixtures.js";
import {createHash} from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";

const {applyEvent,reconcile}=await import("../stripe-worker.js");
const {syncPayment,recover,cancelAction}=await import("../stripe-settlement.js");
const {enroll,scope}=await import("../stripe-consent.js");
const {pay}=await import("../stripe-payment.js");
const {authorizedNext,terms,consentText}=await import("../payment-policy.js");
const {advance,businessDate,scheduleDefaults,payable,scheduledBill}=await import("../billing-core.js");
const {revenueReport}=await import("../../revenue.js");
const actor={uid:"payer",provider:"password"};
const clientId="client",id="bill",link="stripeTestInvoices/"+id,bill="invoices/"+id;
const timestamp=day=>({toDate:()=>new Date(day+"T12:00:00Z"),toMillis:()=>Date.parse(day+"T12:00:00Z")});
const item=(status,amount=1000,key="row",day="2025-02-12")=>({
  id:key,livemode:false,charge:"ch",payment_intent:"pi",amount,currency:"usd",status,
  created:timestamp(day).toMillis()/1000
});

function fixture(){
  const db=memory(),refunds=[],disputes=[],reads=[];
  const invoice={number:"synthetic",currency:"USD",items:[{name:"Example",qty:1,rate:10,billing:"monthly"}]};
  const mapping={intent:"pi",amount:1000,currency:"usd",customer:"cus",instance:"instance",clientId,
    phase:"processing",revision:2,due:"",actorUid:actor.uid,attempt:"attempt",watch:true};
  const charge={id:"ch",customer:"cus",payment_intent:"pi",livemode:false,amount:1000,currency:"usd",paid:true,
    amount_refunded:0,disputed:false,status:"succeeded",payment_method_details:{type:"card"},balance_transaction:{fee:32,currency:"usd"}};
  const pi={id:"pi",amount_received:1000,amount:1000,currency:"usd",customer:"cus",livemode:false,status:"succeeded",
    metadata:{scope,invoiceId:id,instance:"instance",clientId},latest_charge:charge};
  db.put(link,mapping);
  db.put(bill,{clientId,state:"open",revision:2,snapshot:JSON.stringify(invoice),contractId:"c",stripeTest:true,
    settlement:{status:"processing"}});
  db.put("clients/client",{active:true,passwordUid:actor.uid});
  const api=data=>({list:async params=>{
    assert.deepEqual(params,{charge:"ch",limit:100});
    return {data,has_more:false};
  }});
  const stripe={paymentIntents:{retrieve:async key=>{reads.push(key);assert.equal(key,pi.id);return structuredClone(pi);}},
    refunds:api(refunds),disputes:api(disputes)};
  const ctx={db,stripe};
  const event=(type,key="evt",object={payment_intent:"pi"})=>applyEvent(ctx,{
    type,id:key,livemode:false,data:{object:{livemode:false,...object}}
  });
  const report=(range="all",date="2099-12-31")=>revenueReport({clients:[],expenses:[],billingLog:db.rows("billingLog"),
    invoices:[{...db.read(bill),invoice,amount:1000,taxCents:101,paidAt:timestamp("2025-01-13")}]},
    "USD",date,range);
  return {db,ctx,charge,pi,stripe,reads,event,refunds,disputes,report,portal:{...ctx,actor,clientId},
    row:()=>db.read(bill),payment:()=>db.read(link),log:()=>db.rows("billingLog").map(r=>r.action)};
}

test("idle recovery reads one bounded set of positions and leaves issuance alone",async()=>{
  const db=memory(),collection=db.collection;
  const path="stripeTestCursors";
  db.put(path+"/issuance",{day:"today"});
  let reads=0;
  db.doc=()=>assert.fail("unexpected point read");
  db.collection=name=>{
    if(name!==path)return collection(name);
    return {...collection(name),where(field,op,names){
      reads++;
      assert.equal(field,"__name__");
      assert.equal(op,"in");
      assert.deepEqual(names,["history","watch","setup"]);
      return collection(name).where(field,op,names);
    }};
  };
  await reconcile({db});
  assert.equal(reads,1);
  assert.deepEqual(db.rows(path),[{day:"today"}]);
});

test("late ACH failure stays closed, including stale success, replay and a second recovery",async()=>{
  const {db,ctx,charge,pi,row,payment,event,report,log,portal}=fixture();
  charge.payment_method_details.type="us_bank_account";
  pi.status="processing";
  await syncPayment(ctx,id);
  assert.equal(db.rows("billPlans").length,0);
  pi.status="succeeded";
  await syncPayment(ctx,id);
  assert.equal(payment().watch,false);
  const paidAt=row().paidAt;
  pi.status="requires_payment_method";
  charge.status="failed";
  charge.paid=false;
  await event("charge.failed");
  assert.equal(row().settlement.status,"returned");
  assert.equal(row().stripeReversed,1000);
  assert.equal(row().paidAt,paidAt);
  assert.equal(payable(row()),false);
  await event("charge.failed");
  pi.status="succeeded";charge.status="succeeded";charge.paid=true;
  await event("payment_intent.succeeded","old",pi);
  await reconcile(ctx);
  await assert.rejects(pay(portal,{id,revision:row().revision}));
  assert.deepEqual(log(),["paid","returned"]);
  assert.equal(db.rows("billPlans").length,1);
  assert.equal(db.rows("clients/client/work").length,1);
  assert.equal(report().revenue,0);
  assert.equal(report().invoices.paid,0);
  assert.equal(report().fees,32);
});

for(const final of ["won","lost"])test("returned ACH with the same open dispute replays safely through "+final,async()=>{
  const {ctx,charge,pi,disputes,row,log,report,event,db}=fixture();
  charge.payment_method_details.type="us_bank_account";
  await syncPayment(ctx,id);
  pi.status="requires_payment_method";
  pi.amount_received=0;
  Object.assign(charge,{status:"failed",paid:false,disputed:true});
  disputes.push(item("under_review",600));
  await event("charge.failed");
  const receipt=row();
  await reconcile(ctx);
  await event("charge.dispute.updated","replay");
  assert.equal(row(),receipt);
  disputes.push(item("needs_response",100,"extra"));
  await assert.rejects(recover(ctx,id),/Conflicting bank return/);
  disputes.pop();
  disputes[0].status="needs_response";
  await assert.rejects(recover(ctx,id),/Conflicting bank return/);
  disputes[0].status="under_review";
  disputes[0].amount=500;
  await assert.rejects(recover(ctx,id));
  assert.equal(row(),receipt);
  disputes[0].amount=600;
  disputes[0].status=final;
  await reconcile(ctx);
  await reconcile(ctx);
  assert.equal(row().settlement.status,"returned");
  assert.equal(row().stripeDisputed,0);
  assert.equal(report().reversals,1000);
  assert.equal(report().invoices.paid,0);
  assert.deepEqual(log(),["paid","returned","disputed"]);
  assert.equal(db.rows("billPlans").length,1);
});

test("recovery warnings identify each failed record without exposing raw IDs, errors or payloads",async t=>{
  const {ctx,db,stripe,row}=fixture();
  const before=row();
  const warn=t.mock.method(console,"warn",()=>{});
  const planId="synthetic-private-plan";
  db.put("stripeTestConsents/"+planId,{status:"pending",setup:"synthetic-private-setup"});
  stripe.setupIntents={retrieve:async()=>{throw Object.assign(Error("synthetic-private-message"),{code:"synthetic-private-code"});}};
  stripe.refunds.list=async()=>({data:[],has_more:true});
  const tag=path=>createHash("sha256").update(path).digest("hex").slice(0,24);
  await assert.rejects(reconcile(ctx),/incomplete/);
  assert.deepEqual(warn.mock.calls.map(c=>c.arguments),[
    [{operation:"payment-recovery",record:tag(link),reason:"incomplete-history"}],
    [{operation:"setup-recovery",record:tag("stripeTestConsents/"+planId),reason:"unclassified-failure"}]
  ]);
  assert.equal(row(),before);
  assert.equal(db.rows("billingLog").length,0);
});

test("initial failed bank debit is not a return, and no provisional services are created",async()=>{
  const {ctx,db,pi,charge,row}=fixture();
  pi.status="requires_payment_method";
  pi.amount_received=0;
  charge.status="failed";charge.paid=false;charge.payment_method_details.type="us_bank_account";
  await syncPayment(ctx,id);
  assert.equal(row().settlement.status,"failed");
  assert.equal(db.rows("billPlans").length,0);
});

for(const result of ["won","lost","warning_closed"])test("open dispute → "+result+" uses provider state, not event order",async()=>{
  const {ctx,db,charge,disputes,event,report,row,log}=fixture();
  await syncPayment(ctx,id);
  charge.disputed=true;
  disputes.push(item("under_review",400));
  await event("charge.dispute.created");
  assert.equal(report().disputed,400);
  assert.equal(report().invoices.paid,1000);
  disputes[0].status=result;
  await event("charge.dispute.closed","final",{charge:"ch"});
  const revision=row().revision;
  await event("charge.dispute.updated","old",{payment_intent:"pi",status:"under_review"});
  await reconcile(ctx);
  assert.equal(row().revision,revision);
  assert.equal(report().disputed,0);
  assert.equal(report().invoices.paid,result==="lost"?600:1000);
  assert.deepEqual(log(),["paid","disputed",result==="lost"?"lost":"resolved"]);
  assert.equal(db.rows("billPlans").length,1);
  disputes[0].status="needs_response";
  await assert.rejects(recover(ctx,id));
  assert.equal(row().revision,revision);
});

test("partial refunds span months, exclude pending/failed amounts and preserve the last tax cent",async()=>{
  const {ctx,charge,refunds,event,row,report,log}=fixture();
  await syncPayment(ctx,id);
  refunds.push(item("succeeded",500,"a"),item("pending",500,"b","2025-03-15"),item("failed",100,"c"));
  charge.amount_refunded=1000;
  await event("refund.created");
  assert.equal(row().stripeRefunded,500);
  refunds[1].status="succeeded";
  await event("refund.updated","second",{charge:"ch",livemode:undefined});
  assert.equal(row().stripeRefunded,1000);
  refunds.reverse();
  await event("charge.refunded","third");
  await reconcile(ctx);
  assert.equal(row().settlement.status,"refunded");
  const feb=report("month","2025-02-28"),mar=report("month","2025-03-31");
  assert.deepEqual([feb.refunds,mar.refunds],[500,500]);
  assert.deepEqual([feb.taxCollected,mar.taxCollected],[-51,-50]);
  assert.equal(report().revenue,0);
  assert.deepEqual(log(),["paid","refunded","refunded"]);
});

test("already reversed on first delivery never creates work or advances a plan",async()=>{
  const {db,ctx,charge,refunds,log}=fixture();
  charge.amount_refunded=1000;
  refunds.push(item("succeeded"));
  await Promise.allSettled([syncPayment(ctx,id),syncPayment(ctx,id)]);
  await reconcile(ctx);
  assert.deepEqual(log(),["paid","refunded"]);
  assert.equal(db.rows("billPlans").length,0);
  assert.equal(db.rows("clients/client/work").length,0);
});

for(const state of ["prevented","appeal_needs_response","appeal_under_review","unknown"])
  test("unverified dispute "+state+" leaves event unconsumed and financial state unchanged",async()=>{
    const {ctx,db,charge,disputes,row,event,log}=fixture();
    await syncPayment(ctx,id);
    const before=row();
    charge.disputed=true;
    disputes.push(item(state));
    await assert.rejects(event("charge.dispute.updated"),state==="unknown"?/billing details/:/manual review/);
    assert.equal(db.read("stripeTestEvents/evt"),undefined);
    await assert.rejects(reconcile(ctx));
    assert.equal(row(),before);
    assert.deepEqual(log(),["paid"]);
  });

for(const api of ["refunds","disputes"])test(api+" requires explicit has_more=false and rejects incomplete or malformed lists",async()=>{
  const {ctx,stripe,db,row,event}=fixture();
  const before=row();
  const page={data:[item(api==="refunds"?"succeeded":"lost")]};
  stripe[api].list=async()=>page;
  for(const has_more of [true,undefined,null,"false"]){
    page.has_more=has_more;
    await assert.rejects(event("charge.updated"),/Incomplete/);
    assert.equal(row(),before);
    assert.equal(db.read("stripeTestEvents/evt"),undefined);
  }
  page.has_more=false;
  const value=page.data[0];
  for(const invalid of [{charge:"foreign"},{payment_intent:"foreign"},{amount:1001},{currency:"eur"},{livemode:true}]){
    page.data=[{...value,...invalid}];
    await assert.rejects(event("charge.updated"));
  }
  page.data=[value,value];
  await assert.rejects(event("charge.updated"));
  assert.equal(row(),before);
  assert.equal(db.rows("billingLog").length,0);
});

test("bounded sweep passes a failing row, wraps and revisits old watch=false receipts after missed events",async()=>{
  const {ctx,db,pi,stripe,payment,row,refunds,charge}=fixture();
  await syncPayment(ctx,id);
  const reads=[];
  const history=["a","b","c","d","e","f","g","h","i","j","k"];
  for(const key of history){
    db.put("stripeTestInvoices/"+key,{...payment(),intent:key,watch:false});
    db.put("invoices/"+key,row());
  }
  stripe.paymentIntents.retrieve=async key=>{
    reads.push(key);
    if(key==="a")throw Error("synthetic outage");
    return {...pi,id:key,metadata:{...pi.metadata,invoiceId:key==="pi"?id:key},
      latest_charge:{...charge,payment_intent:key,amount_refunded:key==="pi"?charge.amount_refunded:0}};
  };
  stripe.refunds.list=async()=>({data:reads.at(-1)==="pi"?refunds:[],has_more:false});
  const sweep=async()=>{
    const start=reads.length;
    try{await reconcile(ctx);}catch(error){assert.match(error.message,/incomplete/);}
    assert.ok(reads.length-start<=4);
  };
  await sweep();
  assert.ok(reads.includes("pi"));
  charge.amount_refunded=300;
  refunds.push(item("succeeded",300));
  for(let i=0;i<3;i++){
    for(let j=0;j<6;j++){
      const key="z"+i+j;
      db.put("stripeTestInvoices/"+key,{...payment(),intent:key,watch:false});
      db.put("invoices/"+key,row());
    }
    await sweep();
  }
  assert.deepEqual(new Set(reads),new Set([...history,"pi"]));
  assert.equal(reads.filter(k=>k==="pi").length,2);
  assert.equal(row().stripeRefunded,300);
  assert.equal(db.rows("billPlans").length,1);
});

test("one recovery per overlapping lane, no duplicate fee after a late balance",async()=>{
  const {ctx,db,charge,reads,log}=fixture();
  const balance=charge.balance_transaction;
  charge.balance_transaction=null;
  await syncPayment(ctx,id);
  charge.balance_transaction=balance;
  await reconcile(ctx);
  assert.equal(reads.length,2);
  await reconcile(ctx);
  assert.deepEqual(db.rows("stripeTestCursors"),[],"a one-row lap needs no checkpoint writes");
  assert.deepEqual(log(),["paid","fee"]);
  assert.equal(db.rows("billPlans").length,1);
});

test("a legacy paid mapping without a charge ID or watch flag heals a missed full refund",async()=>{
  const {ctx,db,charge,refunds,log,row,payment}=fixture();
  await syncPayment(ctx,id);
  const {watch,settled,outcome,chargeId,...legacy}=payment();
  db.put(link,legacy);
  charge.amount_refunded=1000;
  refunds.push(item("succeeded"));
  await reconcile(ctx);
  await reconcile(ctx);
  assert.equal(row().settlement.status,"refunded");
  assert.deepEqual(log(),["paid","refunded"]);
  assert.equal(db.rows("billPlans").length,1);
});

test("a conflicting refund, oversized reversal or different charge never mutates a posted receipt",async()=>{
  const {ctx,db,charge,refunds,disputes,row}=fixture();
  await syncPayment(ctx,id);
  const before=row();
  charge.amount_refunded=100;
  await assert.rejects(recover(ctx,id));
  refunds.push(item("succeeded",100));
  disputes.push(item("lost",950));
  await assert.rejects(recover(ctx,id));
  disputes.length=0;
  charge.id="different";
  await assert.rejects(recover(ctx,id));
  assert.equal(row(),before);
  assert.equal(db.rows("billingLog").length,1);
});

test("only original current owner may resume inline or request cancellation",async()=>{
  const {ctx,db,pi,portal,row,payment}=fixture();
  Object.assign(pi,{status:"requires_action",next_action:{type:"use_stripe_sdk"},client_secret:"mock"});
  assert.deepEqual(await syncPayment(ctx,id),{status:"action"});
  assert.deepEqual(await recover(portal,id),{status:"action",clientSecret:"mock"});
  pi.next_action.type="redirect_to_url";
  assert.deepEqual(await recover(portal,id),{status:"action"});
  pi.next_action.type="use_stripe_sdk";
  db.put("clients/client",{active:true,passwordUid:"replacement"});
  const changed={...portal,actor:{...actor,uid:"replacement"}};
  await assert.rejects(recover(portal,id));
  assert.deepEqual(await recover(changed,id),{status:"action"});
  await assert.rejects(cancelAction(changed,id,row().revision));
  assert.equal(payment().phase,"action");
});

test("explicit cancellation must be verified, never release on ambiguous response or concurrent processing",async()=>{
  const {ctx,pi,portal,row,payment,stripe}=fixture();
  pi.status="requires_action";
  pi.amount_received=0;
  await syncPayment(ctx,id);
  let canceled=0;
  stripe.paymentIntents.cancel=async(key,params,options)=>{
    canceled++;
    assert.equal(options.idempotencyKey,"sy-cancel-attempt");
    if(canceled===1)throw Error("unknown result");
    pi.status="canceled";
  };
  await assert.rejects(cancelAction(portal,id,1));
  await assert.rejects(cancelAction(portal,id,row().revision),/unknown result/);
  assert.equal(payment().phase,"action");
  pi.status="processing";
  await cancelAction(portal,id,row().revision);
  assert.equal(canceled,1);
  assert.equal(payment().phase,"processing");
  pi.status="requires_action";
  await syncPayment(ctx,id);
  await cancelAction(portal,id,row().revision);
  assert.equal(canceled,2);
  assert.equal(payment().phase,"failed");
  assert.equal(payment().intent,null);
  await assert.rejects(cancelAction(portal,id,row().revision));
});

const plan={...scheduleDefaults(clientId,"2028-01-31"),currency:"USD",cents:1200,discount:200,name:"Hosting"};

test("manual and automatic attempts race once, then missed success recovers without another confirmation",async()=>{
  const db=memory(),date=businessDate(),billId="plan_"+date;
  const p={...plan,id:"plan",next:date,anchor:Number(date.slice(-2)),description:""};
  const next={...p,...advance(p,true)};
  db.put("billPlans/plan",next);
  db.put("clients/client",{active:true,passwordUid:actor.uid});
  db.put("stripeTestCustomers/client",{id:"cus"});
  db.put("stripeTestConsents/plan",{status:"active",terms:terms(p),actor,version:"v",method:"pm",
    customer:"cus",clientId,accepted:timestamp("2024-01-01")});
  db.put("invoices/"+billId,{...scheduledBill(p,{name:"Example"},date),updated:timestamp("2025-01-01")});
  let created=0,confirmed=0,pi;
  const empty={list:async()=>({data:[],has_more:false})};
  const stripe={refunds:empty,disputes:empty,paymentIntents:{
    create:async fields=>{
      created++;
      pi={...fields,id:"pi",livemode:false,status:"requires_payment_method"};
      return pi;
    },
    confirm:async()=>{
      confirmed++;
      const {charge}=fixture();
      Object.assign(pi,{status:"succeeded",amount_received:1000,latest_charge:charge});
      throw Error("synthetic timeout");
    },
    retrieve:async()=>pi
  }};
  const ctx={db,stripe,clientId,enabled:async()=>true};
  const manual=()=>pay({...ctx,actor},{id:billId,revision:1,token:"synthetic",amount:1});
  const auto=()=>pay(ctx,{id:billId});
  await Promise.allSettled([manual(),auto(),manual()]);
  assert.equal(db.read("invoices/"+billId).settlement.status,"processing");
  await reconcile(ctx);
  await reconcile(ctx);
  await auto();
  await assert.rejects(manual());
  assert.deepEqual([created,confirmed,pi.amount],[1,1,1000]);
  assert.equal(db.read("invoices/"+billId).state,"paid");
  assert.equal(db.read("billPlans/plan"),next);
  assert.equal(db.rows("clients/client/work").length,1);
  assert.deepEqual(db.rows("billingLog").map(r=>r.action),["paid"]);
});

test("missing latest charge uses the bound ACH charge, then a lost dispute cannot reverse it twice",async()=>{
  const {ctx,charge,pi,stripe,db,payment,disputes,report,row,log}=fixture();
  charge.payment_method_details.type="us_bank_account";
  await syncPayment(ctx,id);
  const {settled,outcome,...legacy}=payment();
  db.put(link,legacy);
  pi.latest_charge=null;
  pi.status="requires_payment_method";
  pi.amount_received=0;
  stripe.charges={retrieve:async key=>{assert.equal(key,"ch");return {...charge,status:"failed",paid:false};}};
  await reconcile(ctx);
  disputes.push(item("lost"));
  await reconcile(ctx);
  assert.equal(row().settlement.status,"returned");
  assert.equal(row().stripeReversed,1000);
  assert.equal(report().reversals,1000);
  assert.deepEqual(log(),["paid","returned"]);
});

test("a stale concurrent snapshot cannot erase a newly committed loss",async()=>{
  const {ctx,db,stripe,disputes,charge,row,log}=fixture();
  await syncPayment(ctx,id);
  const read=stripe.paymentIntents.retrieve;
  stripe.paymentIntents.retrieve=async key=>{
    const stale=await read(key);
    stripe.paymentIntents.retrieve=read;
    charge.disputed=true;
    disputes.push(item("lost"));
    await syncPayment(ctx,id);
    return stale;
  };
  await assert.rejects(syncPayment(ctx,id),/Settlement changed/);
  assert.equal(row().settlement.status,"lost");
  assert.deepEqual(log(),["paid","lost"]);
  assert.equal(db.rows("billPlans").length,1);
});

test("projected autopay checks payer, first discount and cadence, including ordinary advancement",()=>{
  const a={status:"active",terms:terms(plan),owner:"owner"};
  const next={...plan,...advance(plan,true)};
  assert.ok(authorizedNext(plan,a,"owner"));
  assert.ok(authorizedNext(next,a,"owner"));
  assert.ok(!authorizedNext(next,a,"other"));
  for(const change of [{discount:200},{next:"2028-02-28"},{allowAuto:false},{state:"paused"}])
    assert.ok(!authorizedNext({...next,...change},a,"owner"));
});

test("enrollment reserves before provider writes, rejects active/pending and concurrent requests",async()=>{
  const {db,portal,stripe}=fixture();
  let writes=0;
  stripe.customers={create:async()=>{writes++;return {id:"cus",livemode:false};}};
  stripe.setupIntents={create:async()=>{writes++;return {id:"si",customer:"cus",livemode:false};}};
  db.put("billPlans/plan",plan);
  const input={id:"plan",text:consentText(plan),accept:true,revision:plan.revision};
  const key="stripeTestConsents/plan";
  for(const status of ["active","pending"]){
    db.put(key,{status});
    await assert.rejects(enroll(portal,input));
    assert.equal(writes,0);
  }
  db.put(key,{status:"revoked"});
  const results=await Promise.allSettled([enroll(portal,input),enroll(portal,input)]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(writes,2);
  assert.equal(db.read(key).status,"pending");
  assert.equal(db.rows("stripeTestConsentHistory").length,1);
});

test("sweep recovers a missed setup and cannot revive revoked authorization",async()=>{
  const {db,ctx,stripe}=fixture();
  const path="stripeTestConsents/plan";
  const pending={status:"pending",setup:"si",clientId,customer:"cus",actor,version:"v",
    terms:terms(plan),text:consentText(plan)};
  db.put("billPlans/plan",plan);
  db.put(path,pending);
  const setup={status:"succeeded",id:"si",customer:"cus",livemode:false,
    metadata:{scope,planId:"plan",clientId,version:"v"},
    payment_method:{id:"pm",type:"card",card:{brand:"Synthetic",last4:"0000"},customer:"cus",livemode:false}};
  stripe.setupIntents={retrieve:async()=>setup};
  await reconcile(ctx);
  assert.equal(db.read(path).status,"active");
  db.put(path,pending);
  stripe.setupIntents.retrieve=async()=>{db.put(path,{...pending,status:"revoked"});return setup;};
  await reconcile(ctx);
  assert.equal(db.read(path).status,"revoked");
  assert.equal(db.rows("stripeTestConsentHistory").length,1);
});
