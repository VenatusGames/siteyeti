import assert from "node:assert/strict";
import test from "node:test";
import {initializeApp,deleteApp} from "firebase-admin/app";
import {getFirestore,Timestamp} from "firebase-admin/firestore";
import {businessDate,advance,scheduleDefaults,scheduledBill,shift} from "../billing-core.js";
import {canCollect,invoiceTerms,matchesProfile,terms} from "../payment-policy.js";
import {applyEvent} from "../stripe-worker.js";
import {localOnly} from "../stripe-local.js";
import {pay} from "../stripe-payment.js";
import {checkIntent,syncPayment} from "../stripe-settlement.js";
import {scope} from "../stripe-consent.js";

const actor={provider:"password",uid:"client"};
const local={FUNCTIONS_EMULATOR:"true",GCLOUD_PROJECT:"demo-siteyeti",FIRESTORE_EMULATOR_HOST:"127.0.0.1:8787",FIREBASE_AUTH_EMULATOR_HOST:"127.0.0.1:9099"};
test("test mode requires loopback, emulator project, and both emulator services",()=>{
  assert.ok(localOnly(local));
  for(const key of Object.keys(local))assert.equal(localOnly({...local,[key]:""}),false);
  assert.equal(localOnly({...local,FIRESTORE_EMULATOR_HOST:"other:8787"}),false);
  assert.ok(matchesProfile({active:true,passwordUid:actor.uid},actor));
  assert.equal(matchesProfile({active:true,passwordUid:"other"},actor),false);
  assert.equal(matchesProfile({active:false,passwordUid:actor.uid},actor),false);
  assert.equal(matchesProfile({active:true,email:"x@example.org"},{uid:"x",provider:"google.com",email:""}),false);
});

function fixture(id,clientId,date){
  const p={...scheduleDefaults(clientId,date),id,currency:"USD",name:"Hosting",description:"",cents:5000,tax:100,discount:500};
  const invoice={...scheduledBill(p,{name:"Test client"},date),updated:Timestamp.fromMillis(200)};
  const a={clientId,status:"active",actor,version:"one",terms:terms(p),customer:"customer",method:"method",accepted:Timestamp.fromMillis(100)};
  return {p:{...p,...advance(p,true)},invoice,a};
}

test("autopay is per service, amount, date and consent, never an old request",()=>{
  const date="2028-01-31";
  const {invoice,p,a}=fixture("service","client",date);
  assert.equal(invoiceTerms({...invoice,amount:2}).amount,4600);
  assert.equal(canCollect(invoice,p,a,date),true);
  assert.equal(canCollect(invoice,p,{requested:true},date),false);
  assert.equal(canCollect(invoice,p,{...a,status:"revoked"},date),false);
  assert.equal(canCollect(invoice,p,{...a,accepted:Timestamp.fromMillis(300)},date),false);
  assert.equal(canCollect(invoice,p,a,shift(date,1)),false);
  for(const change of [{state:"paused"},{allowAuto:false},{currency:"CAD"},{cents:5100},{cycle:"annual"}])
    assert.equal(canCollect(invoice,{...p,...change},a,date),false);
  for(const change of [{state:"paid"},{settlement:{status:"processing"}},{stripeTest:true},{clientId:"other"}])
    assert.equal(canCollect({...invoice,...change},p,a,date),false);
});

test("reject a live or mismatched intent even with plausible metadata",()=>{
  const p={amount:100,currency:"usd",intent:"pi",clientId:"client",customer:"customer",instance:"instance"};
  const pi={...p,id:"pi",livemode:false,metadata:{scope,clientId:p.clientId,instance:p.instance,invoiceId:"one"}};
  checkIntent(pi,p,"one");
  for(const change of [{amount:101},{currency:"cad"},{customer:"other"},{livemode:true},{id:"other"}])
    assert.throws(()=>checkIntent({...pi,...change},p,"one"));
});

// No Stripe SDK calls, credentials, email or external resources.
const emulator=/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||"");
test("one confirmation wins, early payment suppresses autopay, webhook replay does not book twice",
  {skip:!emulator},async()=>{
    const app=initializeApp({projectId:"demo-siteyeti"},"stripe-local-test");
    const db=getFirestore(app);
    try{
      for(const scenario of ["early","race","auto"]){
        const client=db.collection("clients").doc(),plan=db.collection("billPlans").doc();
        const clientId=client.id,date=shift(businessDate(),scenario==="early"?2:0),id=plan.id+"_"+date;
        const {invoice,p,a}=fixture(plan.id,clientId,date);
        const ref=db.doc("invoices/"+id);
        await client.set({active:true,passwordUid:actor.uid});
        await db.doc("stripeTestCustomers/"+clientId).set({id:a.customer});
        await db.doc("stripeTestConsents/"+plan.id).set(a);
        await plan.set(p);
        await ref.set(invoice);
        let pi,confirmations=0;
        const stripe={paymentIntents:{
          create:async fields=>(pi={...fields,id:"pi_"+plan.id,livemode:false,status:"requires_payment_method"}),
          confirm:async(key,params)=>{
            confirmations++;
            assert.equal(key,pi.id);
            if(scenario==="auto")assert.equal(params.off_session,true);
            pi.status="succeeded";
            pi.amount_received=pi.amount;
            pi.latest_charge={id:"ch_"+plan.id,status:"succeeded",customer:pi.customer,
              livemode:false,amount:pi.amount,paid:true,currency:pi.currency,payment_intent:key,
              balance_transaction:{currency:pi.currency,fee:120},amount_refunded:0};
            return pi;
          },
          retrieve:async()=>pi
        },refunds:{list:async()=>({data:[],has_more:false})},disputes:{list:async()=>({data:[],has_more:false})}};
        const ctx={db,stripe,clientId,enabled:async()=>true};
        const manual=()=>pay({...ctx,actor},{id,token:plan.id,revision:1,amount:1});
        const auto=()=>pay(ctx,{id});
        await assert.rejects(pay({...ctx,actor,clientId:"other"},{id,token:"other",revision:1}));
        if(scenario==="race")await Promise.allSettled([manual(),auto(),manual()]);
        else if(scenario==="early")await manual();
        await auto();
        assert.equal(confirmations,1);
        assert.equal(pi.amount,4600);
        assert.equal((await ref.get()).data().state,"paid");
        const event={id:"evt_"+plan.id,livemode:false,type:"payment_intent.succeeded",data:{object:pi}};
        await applyEvent(ctx,event);
        await applyEvent(ctx,event);
        await syncPayment(ctx,id);
        const log=await db.collection("billingLog").where("target","==",id).get();
        assert.equal(log.size,1);
        assert.equal(log.docs[0].data().fee,120);
        assert.equal((await client.collection("work").get()).size,1);
      }
    }finally{await deleteApp(app);}
  });
