import {memory} from "./offline-fixtures.js";
import test from "node:test";
import assert from "node:assert/strict";

const {productionPreflight,productionWebhookHint}=await import("../stripe-gateway.js");
const {scheduleDefaults,businessDate,advance,scheduledBill}=await import("../billing-core.js");
const {productionStore,mode}=await import("../stripe-mode.js");
const {stripeBilling,stripeBillingWebhook,stripeBillingCycle,dispatch,permissions}=await import("../stripe-production.js");
const {applyEvent,cycle,reconcile}=await import("../stripe-worker.js");
const {pay}=await import("../stripe-payment.js");
const {consentText,checkoutAction}=await import("../payment-policy.js");
const {syncSetup}=await import("../stripe-consent.js");
const project="siteyeti-327f1",clientId="A".repeat(20);

test("release is locked and environment values alone cannot register a live function",()=>{
  assert.deepEqual([stripeBilling,stripeBillingWebhook,stripeBillingCycle],[undefined,undefined,undefined]);
  assert.deepEqual(permissions({SITEYETI_AUTOPAY:"enabled"}),{manual:false,autopay:false});
  assert.throws(()=>productionStore({projectId:"demo-siteyeti"}));
  assert.throws(()=>productionStore({projectId:"siteyeti-dev"}));
});

test("a missing history index produces a safe diagnostic while collection is locked",async t=>{
  const store=memory();
  const db=productionStore({...store,projectId:project,collection(name){
    const source=store.collection(name);
    if(name==="stripeLiveInvoices")source.orderBy=()=>{
      throw Object.assign(Error("The query requires an index. Private URL"),{code:9});
    };
    return source;
  }});
  const warning=t.mock.method(console,"warn",()=>{});
  await assert.rejects(cycle({db,manual:false,autopay:false}),/incomplete/);
  assert.deepEqual(warning.mock.calls.map(c=>c.arguments),[
    [{operation:"payment-reconciliation",reason:"missing-index"}]
  ]);
});

test("Billing and Documents only offer payment for an eligible invoice in the current mode",()=>{
  const session={live:true,manual:true};
  const row={state:"open",amount:800,invoice:{currency:"USD"},clientSignature:{},studioSignature:{}};
  assert.equal(checkoutAction(session,row),"Pay now");
  assert.equal(checkoutAction({},row),"Pay now · Test");
  for(const patch of [{state:"paid"},{clientSignature:null},{stripeTest:true},{amount:0},
    {settlement:{status:"processing"}},{settlement:{status:"failed"}}])
    assert.equal(checkoutAction(session,{...row,...patch}),"");
  assert.equal(checkoutAction(undefined,row),"");
  assert.equal(checkoutAction({...session,manual:false},row),"");
  const pending={...row,stripeLive:true,settlement:{status:"processing"}};
  assert.equal(checkoutAction({},pending),"");
  assert.equal(checkoutAction(session,pending),"Check payment");
  pending.settlement.status="action";
  assert.equal(checkoutAction(session,pending),"Authenticate");
  assert.equal(checkoutAction({...session,manual:false},pending),"Check payment");
  pending.settlement.status="failed";
  assert.equal(checkoutAction(session,pending),"Pay now");
});

function fixture(){
  const storage=memory();
  storage.put("clients/"+clientId,{active:true,passwordUid:"owner"});
  const row={revision:1,clientId,state:"open",contractId:"signed",
    snapshot:JSON.stringify({currency:"USD",items:[{qty:1,rate:10,discount:{type:"fixed",value:2}}]})};
  storage.put("invoices/bill",row);
  const db={projectId:project,doc:path=>({get:()=>storage.doc(path).get()})};
  const auth={verifyIdToken:async(_,checkRevoked)=>{
    assert.equal(checkRevoked,true);
    return {uid:"owner",aud:project,firebase:{sign_in_provider:"password"}};
  }};
  const ctx={db,auth,env:{GCLOUD_PROJECT:project}};
  const request={auth:{uid:"owner"},rawRequest:{get:k=>k==="origin"?"https://siteyeti.dev":"Bearer mock"},
    data:{op:"pay",clientId,id:"bill",revision:1,amount:1,currency:"EUR",live:true}};
  return {ctx,request,row,storage};
}

test("preflight reads the signed price and cannot write, charge, or forward browser overrides",async()=>{
  const {ctx,request,row,storage}=fixture();
  const result=await productionPreflight(ctx,request);
  assert.deepEqual(result.bill,{amount:800,currency:"usd",due:""});
  assert.equal(result.live,undefined);
  assert.equal(storage.read("invoices/bill"),row);
  for(const patch of [{revision:2},{clientId:"other"},{state:"paid"},{stripeTest:true},
    {contractId:null},{settlement:{status:"processing"}},{settlement:{status:"action"}}]){
    storage.put("invoices/bill",{...row,...patch});
    await assert.rejects(productionPreflight(ctx,request));
  }
});

test("production preflight rejects wrong project, emulator, origin, revoked identity and reassignment",async()=>{
  const {ctx,request,storage}=fixture();
  for(const patch of [{GCLOUD_PROJECT:"demo-siteyeti"},{GCLOUD_PROJECT:"siteyeti-dev"},{FUNCTIONS_EMULATOR:"true"},
    {FIRESTORE_EMULATOR_HOST:"localhost"},{FIREBASE_AUTH_EMULATOR_HOST:"localhost"}])
    await assert.rejects(productionPreflight({...ctx,env:{...ctx.env,...patch}},request));
  await assert.rejects(productionPreflight(ctx,{...request,rawRequest:{get:()=>"http://localhost"}}));
  await assert.rejects(productionPreflight(ctx,{...request,auth:{uid:"other"}}));
  await assert.rejects(productionPreflight({...ctx,auth:{verifyIdToken:async()=>{throw Error("revoked");}}},request),
    err=>err.code==="unauthenticated");
  for(const profile of [{active:false,passwordUid:"owner"},{active:true,passwordUid:"other"}]){
    storage.put("clients/"+clientId,profile);
    await assert.rejects(productionPreflight(ctx,request));
  }
});

test("recurring preflight requires opt-in and returns only the stored plan quote",async()=>{
  const {ctx,request,storage}=fixture();
  const plan={...scheduleDefaults(clientId,"2030-01-01"),cents:1200,name:"Synthetic",currency:"USD"};
  storage.put("billPlans/plan",plan);
  Object.assign(request.data,{op:"enroll",id:"plan",cents:1});
  await assert.rejects(productionPreflight(ctx,request));
  request.data.accept=true;
  const result=await productionPreflight(ctx,request);
  assert.equal(result.plan.cents,1200);
  assert.equal(result.plan.next,plan.next);
  assert.equal(result.status,undefined);
  storage.put("billPlans/plan",{...plan,allowAuto:false});
  await assert.rejects(productionPreflight(ctx,request));
});

for(const manual of [true,false])test("isolated live simulation with "+(manual?"early manual payment":"autopay")+" and webhook replay",async()=>{
  const {ctx,request,storage}=fixture();
  const db=productionStore({...storage,projectId:project});
  const today=businessDate(),id="plan_"+today;
  const plan={...scheduleDefaults(clientId,today),id:"plan",description:"",currency:"USD",name:"Example",cents:1200,discount:200};
  storage.put("billPlans/plan",plan);
  const actor={uid:"owner",provider:"password"};
  let setup,pi,confirmations=0;
  const empty={list:async()=>({data:[],has_more:false})};
  const stripe={customers:{create:async()=>({id:"customer",livemode:true})},
    setupIntents:{
      create:async fields=>(setup={...fields,id:"setup",livemode:true}),
      retrieve:async()=>({...setup,status:"succeeded",payment_method:{id:"method",type:"card",customer:"customer",
        livemode:true,card:{brand:"Example",last4:"0000"}}})
    },
    paymentIntents:{
      create:async fields=>(pi={...fields,id:"intent",livemode:true,status:"requires_payment_method"}),
      confirm:async(key,options)=>{
        confirmations++;
        assert.equal(key,"intent");
        assert.equal(!!options.off_session,!manual);
        Object.assign(pi,{status:"succeeded",amount_received:1000,latest_charge:{
          id:"charge",customer:"customer",livemode:true,amount:1000,currency:"usd",
          payment_intent:key,paid:true,status:"succeeded",amount_refunded:0,balance_transaction:{currency:"usd",fee:30}}});
      },
      retrieve:async()=>pi
    },refunds:empty,disputes:empty};
  const worker={db,stripe,clientId,manual:true,autopay:true,enabled:async()=>true};
  const portal={...worker,actor};
  request.data={op:"enroll",id:"plan",clientId,revision:1,accept:true,text:consentText(plan)};
  const approved=await productionPreflight(ctx,request);
  await assert.rejects(dispatch(portal,request,approved));
  request.data.text=consentText(plan,true);
  await assert.rejects(dispatch({...portal,autopay:false},request,approved));
  await dispatch(portal,request,approved);
  await syncSetup(worker,"plan");
  assert.equal(storage.read("clients/"+clientId+"/liveAutopay/plan").status,"active");
  assert.equal(storage.read("stripeTestConsents/plan"),undefined);
  const bill=scheduledBill(plan,{name:"Example"},today);
  storage.put("invoices/"+id,{...bill,updated:{toMillis:()=>Date.now()+500}});
  storage.put("billPlans/plan",{...plan,...advance(plan,true)});
  request.data={op:"pay",id,clientId,revision:1,amount:1,token:"ctoken_synthetic"};
  const quote=await productionPreflight(ctx,request);
  await assert.rejects(dispatch({...portal,manual:false},request,quote));
  await assert.rejects(pay({...worker,autopay:false},{id}));
  if(manual)await dispatch(portal,request,quote);
  await pay(worker,{id});
  assert.equal(pi.amount,1000);
  assert.equal(pi.metadata.scope,mode(db).scope);
  assert.equal(storage.read("invoices/"+id).stripeLive,true);
  assert.equal(storage.read("stripeTestInvoices/"+id),undefined);
  const event={id:"delivery",livemode:true,type:"payment_intent.succeeded",data:{object:pi}};
  await applyEvent(worker,{...event,livemode:false});
  await applyEvent(worker,{...event,data:{object:{...pi,metadata:{...pi.metadata,scope:"other"}}}});
  assert.equal(storage.read("stripeLiveEvents/delivery"),undefined);
  await applyEvent(worker,event);
  await applyEvent(worker,event);
  await reconcile(worker);
  assert.ok(storage.read("stripeLiveEvents/delivery"));
  assert.equal(confirmations,1);
  assert.equal(storage.rows("billingLog").length,1);
  assert.equal(storage.rows("clients/"+clientId+"/work").length,1);
});

test("webhook checks raw bytes, direct account and mode, returning identifiers only",()=>{
  const {ctx}=fixture();
  const rawBody=Buffer.from("synthetic");
  const request={rawBody,method:"POST",get:()=>"mock",body:{status:"succeeded"}};
  const object={livemode:true,id:"dispute",payment_intent:"intent",amount:99};
  const event={id:"event",type:"charge.dispute.closed",livemode:true,data:{object}};
  const verify=(bytes,sig)=>{assert.equal(bytes,rawBody);assert.equal(sig,"mock");return event;};
  assert.deepEqual(productionWebhookHint({...ctx,verify},request),{eventId:"event",intent:"intent"});
  for(const patch of [{method:"GET"},{rawBody:"synthetic"},{get:()=>""}])
    assert.throws(()=>productionWebhookHint({...ctx,verify},{...request,...patch}));
  for(const patch of [{livemode:false},{account:"other"},{context:"other"},{data:{object:{...object,livemode:false}}}])
    assert.throws(()=>productionWebhookHint({...ctx,verify:()=>({...event,...patch})},request));
  assert.throws(()=>productionWebhookHint({...ctx,verify:()=>{throw Error("invalid");}},request),/Invalid webhook signature/);
});
