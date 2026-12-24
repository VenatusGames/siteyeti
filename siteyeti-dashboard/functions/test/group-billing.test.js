import {memory} from "./offline-fixtures.js";
import test from "node:test";
import assert from "node:assert/strict";
const {businessDate,scheduleDefaults,shift}=await import("../billing-core.js");
const {billGroups,buildIssue}=await import("../group-billing.js");
const {enrollmentText,invoiceTerms}=await import("../payment-policy.js");
const {productionStore}=await import("../stripe-mode.js");
const {dispatch}=await import("../stripe-production.js");
const {syncSetup,revoke}=await import("../stripe-consent.js");
const {pay}=await import("../stripe-payment.js");
const {applyEvent,reconcile}=await import("../stripe-worker.js");
const {profileItemsForBill}=await import("../invoice-items.js");
const clientId="A".repeat(20),today=businessDate(),actor={uid:"owner",provider:"password"};
const a={...scheduleDefaults(clientId,today),id:"a",currency:"USD",name:"Hosting",description:"",cents:2500,tax:100,discount:500,source:"prior"};
const b={...a,id:"b",cycle:"annual",name:"Support",cents:5000,tax:200,discount:0,source:""};
const client={active:true,passwordUid:"owner",name:"Sample"};

test("one stable bill, individual tax and discounts, separate dates, one-offs, clients and currencies",()=>{
  const plans=[a,b,{...b,id:"c",clientId:"else"},{...a,id:"d",next:shift(today,1)},{...b,id:"e",currency:"CAD"},
    {...a,id:"f",cycle:"once"},{...a,id:"g",cycle:"once"}];
  assert.deepEqual(billGroups(plans).map(g=>g.length),[2,1,1,1,1,1]);
  const issue=buildIssue([b,a],client,today);
  assert.deepEqual(issue,buildIssue([a,b],client,today));
  assert.equal(invoiceTerms(issue.row).amount,7300);
  assert.equal(issue.amount,7300);
  assert.notEqual(issue.updates[0].changes.next,issue.updates[1].changes.next);
  assert.equal(issue.updates[0].changes.discount,0);
  const doc=JSON.parse(issue.row.snapshot);
  const work=profileItemsForBill(issue.id,issue.row,doc,today);
  assert.equal(work[0],null);
  assert.equal(work[1].billing,"annual");
  assert.equal(work[1].paidCents,5200);
  for(const other of [...plans.slice(2),a,{...b,state:"paused"},{...b,cents:99999999}])
    assert.throws(()=>buildIssue([a,other],client,today));
});

async function fixture(){
  const store=memory(),db=productionStore({...store,projectId:"siteyeti-327f1"});
  store.put("clients/"+clientId,client);
  for(const p of [a,b])store.put("billPlans/"+p.id,p);
  let setup,pi;
  const calls={setup:0,create:0,confirm:0};
  const empty={list:async()=>({data:[],has_more:false})};
  const stripe={refunds:empty,disputes:empty,customers:{create:async()=>({id:"customer",livemode:true})},
    setupIntents:{create:async fields=>{calls.setup++;return setup={...fields,id:"setup",livemode:true};},
      retrieve:async()=>({...setup,status:"succeeded",payment_method:{id:"method",type:"card",customer:"customer",
        livemode:true,card:{brand:"Example",last4:"0000"}}})},
    paymentIntents:{create:async fields=>{calls.create++;return pi={...fields,id:"intent",livemode:true,status:"requires_payment_method"};},
      confirm:async(key,options)=>{
        calls.confirm++;
        assert.equal(pi.amount,7300);
        assert.equal(key,"intent");
        if(options.off_session)assert.equal(options.payment_method,"method");
        Object.assign(pi,{status:"succeeded",amount_received:7300,latest_charge:{id:"charge",customer:"customer",
          livemode:true,amount:7300,currency:"usd",payment_intent:key,paid:true,status:"succeeded",amount_refunded:0,
          balance_transaction:{currency:"usd",fee:90}}});
      },retrieve:async()=>pi}};
  const worker={db,stripe,clientId,manual:true,autopay:true,enabled:async()=>true};
  const portal={...worker,actor},request={data:{accept:true,text:enrollmentText([a,b],true),additional:[{id:b.id,revision:1}]}};
  const start=()=>dispatch(portal,request,{op:"enroll",id:a.id,revision:1,clientId,actor});
  const {id,row,updates}=buildIssue([a,b],client,today);
  const issue=()=>{
    for(const u of updates)store.put("billPlans/"+u.id,{...store.read("billPlans/"+u.id),...u.changes});
    store.put("invoices/"+id,{...row,updated:{toMillis:()=>Date.now()+100}});
  };
  const ready=async()=>{await start();await syncSetup(worker,"b");await syncSetup(worker,"a");issue();};
  return {portal,worker,calls,request,store,start,ready,id,stripe,pi:()=>pi,
    manual:()=>pay(portal,{id,token:"synthetic",revision:1,amount:1}),auto:()=>pay(worker,{id})};
}

test("reject stale, foreign, duplicate or changed enrollments before provider writes",async()=>{
  const {store,start,calls,request}=await fixture();
  for(const patch of [{clientId:"foreign"},{currency:"CAD"},{revision:2},{cents:2},{allowAuto:false}]){
    store.put("billPlans/b",{...b,...patch});
    await assert.rejects(start());
  }
  store.put("billPlans/b",b);
  request.data.additional=[{id:"a",revision:1}];
  await assert.rejects(start());
  assert.equal(calls.setup,0);
});

for(const scenario of ["automatic","manual","race"])test("grouped "+scenario+" payment reconciles only once",async()=>{
  const {ready,auto,manual,store,id,worker,calls,pi}=await fixture();
  await ready();
  if(scenario==="manual")await manual();
  if(scenario==="race")await Promise.allSettled([auto(),manual(),auto()]);
  await auto();
  await auto();
  await applyEvent(worker,{id:"delivery",livemode:true,type:"payment_intent.succeeded",data:{object:pi()}});
  await reconcile(worker);
  assert.deepEqual(calls,{setup:1,create:1,confirm:1});
  assert.equal(store.read("invoices/"+id).state,"paid");
  assert.equal(store.rows("billingLog").length,1);
  const services=store.rows("clients/"+clientId+"/work");
  assert.equal(services.length,1);
  assert.equal(services[0].billing,"annual");
  assert.equal(store.read("billPlans/a").count,1);
  assert.equal(store.read("billPlans/b").count,1);
});

test("mixed mandates, owners, methods, changed terms, revoked services and mismatched line amounts require manual payment",async()=>{
  const {ready,auto,store,id,portal,calls,manual}=await fixture();
  await ready();
  const path="stripeLiveConsents/b",approval=store.read(path);
  for(const patch of [{method:"different"},{customer:"different"},{actor:{...actor,uid:"other"}},
    {clientId:"other"},{status:"pending"},{bundle:"other"},{version:"other"},{activated:null}]){
    store.put(path,{...approval,...patch});await auto();
  }
  store.put(path,approval);
  const plan=store.read("billPlans/b");
  store.put("billPlans/b",{...plan,cents:10});await auto();
  store.put("billPlans/b",plan);
  const row=store.read("invoices/"+id),doc=JSON.parse(row.snapshot);
  doc.items[0].rate="27.00";doc.items[1].rate="51.00";
  store.put("invoices/"+id,{...row,snapshot:JSON.stringify(doc)});await auto();
  store.put("invoices/"+id,row);
  await revoke(portal,"b");await auto();
  assert.equal(calls.create,0);
  await manual();
  assert.equal(calls.confirm,1);
});

test("revoke a secondary authorization after reservation and before dispatch",async()=>{
  const {ready,auto,portal,calls,stripe}=await fixture();
  await ready();
  const create=stripe.paymentIntents.create;
  stripe.paymentIntents.create=async f=>{await revoke(portal,"b");return create(f);};
  await auto();await auto();
  assert.equal(calls.confirm,0);
});
