import test from "node:test";
import assert from "node:assert/strict";
import {offerAutopay,paymentElementOptions,portalSession,sandboxPayments} from "./stripe-checkout.js";
import {scheduleDefaults} from "./functions/billing-core.js";
import {renewalPlans} from "./functions/invoice-items.js";
import {billingSummary} from "./billing.js";
import {checkoutAction} from "./functions/payment-policy.js";

test("Endive browser payment methods match the server's currency allowlist",()=>{
  assert.deepEqual(paymentElementOptions("USD",1234),{
    mode:"payment",currency:"usd",amount:1234,allowedPaymentMethodTypes:["card","us_bank_account"],
    paymentMethodOptions:{us_bank_account:{verification_method:"instant"}}
  });
  assert.deepEqual(paymentElementOptions("CAD",500),{
    mode:"payment",currency:"cad",amount:500,allowedPaymentMethodTypes:["card"]
  });
});

test("hosted sandbox accepts only explicitly enabled test checkout",()=>{
  const row={state:"open",amount:100,invoice:{currency:"USD"},clientSignature:{},studioSignature:{}};
  for(const key of ["invalid","pk_live_fixture"])assert.throws(()=>portalSession({key,manual:true}));
  assert.throws(()=>portalSession({key:"pk_test_fixture",manual:false}));
  const session=portalSession({key:"pk_test_fixture",manual:true,autopay:true});
  assert.equal(session.live,false);
  assert.equal(checkoutAction(session,row),"Pay now · Test");
  assert.equal(checkoutAction(session,{...row,stripeLive:true}),"");
});

test("offer fresh opt-in for new schedules and paid recurring lines only",()=>{
  const session={live:true,manual:true,autopay:true,plansReady:true,plans:new Map()};
  const date="2027-01-01";
  const plan={...scheduleDefaults("client",date),id:"plan",cents:500,currency:"USD"};
  const invoice={currency:"USD",items:[{name:"Design",qty:1,rate:60,billing:"once"},
    {name:"Hosting",qty:1,rate:5,billing:"monthly"}]};
  const renewals=renewalPlans("invoice",invoice,"client",date);
  assert.equal(renewals.length,1);
  assert.equal(offerAutopay(session,renewals[0].plan),true);
  assert.equal(offerAutopay(session,plan),true);
  for(const patch of [{cycle:"once"},{allowAuto:false},{state:"paused"},{state:"ended"},{next:""}])
    assert.equal(offerAutopay(session,{...plan,...patch}),false);
  for(const field of ["live","manual","autopay","plansReady"])
    assert.equal(offerAutopay({...session,[field]:false},plan),false);
  for(const status of ["active","pending","unknown","revoked"]){
    session.plans.set(plan.id,{status});
    assert.equal(offerAutopay(session,plan),status==="revoked");
  }
});

test("the portal highlights a single service or links to a choice without enrolling anyone",()=>{
  const first={...scheduleDefaults("client","2027-01-01"),id:"one",name:"Hosting",currency:"USD",cents:500};
  const data={invoices:[],billPlans:[first,{...first,clientId:"other",id:"other"}]};
  const payments={live:true,manual:true,autopay:true,plansReady:true,plans:new Map()};
  const ctx={payments,data,btn:(label,action,id)=>[label,action,id].join("/"),escapeText:String,price:String};
  const summary=()=>billingSummary(ctx,"client",true);
  assert.match(summary(),/Set Up Autopay\/portal-autopay\/one/);
  data.billPlans.push({...first,name:"Maintenance",id:"two"});
  assert.match(summary(),/Choose Services\/portal-methods\/USD/);
  assert.match(summary(),/Set Up Autopay\/portal-autopay-all\/USD/);
  assert.match(summary(),/Upcoming Bills.*>1</);
  assert.equal(payments.plans.size,0);
  payments.plans.set("one",{status:"active"});
  assert.match(summary(),/Set Up Autopay\/portal-autopay\/two/);
  payments.autopay=false;
  assert.doesNotMatch(summary(),/autopay-offer/);
});

test("the sandbox bootstrap ignores the emulator, wrong origin and wrong project",async t=>{
  const {EMULATOR_TEST,location}=globalThis;
  t.after(()=>{Object.assign(globalThis,{EMULATOR_TEST,location});});
  const app={options:{projectId:"siteyeti-327f1"}};
  globalThis.EMULATOR_TEST=true;
  globalThis.location={origin:"https://siteyeti.dev"};
  assert.equal(await sandboxPayments(app),undefined);
  globalThis.EMULATOR_TEST=false;
  assert.equal(await sandboxPayments({options:{projectId:"demo-siteyeti"}}),undefined);
  globalThis.location={origin:"https://siteyeti.dev",pathname:"/portal/"};
  assert.equal(await sandboxPayments({options:{projectId:"siteyeti-dev"}}),undefined);
  globalThis.location={origin:"http://localhost"};
  assert.equal(await sandboxPayments(app),undefined);
});
