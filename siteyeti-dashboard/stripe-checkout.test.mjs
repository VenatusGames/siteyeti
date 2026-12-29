import test from "node:test";
import assert from "node:assert/strict";
import {offerAutopay,paymentElementOptions,portalSession,productionPayments} from "./stripe-checkout.js";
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

test("paused or malformed configuration cannot offer checkout or autopay",()=>{
  const row={state:"open",amount:100,invoice:{currency:"USD"},clientSignature:{},studioSignature:{}};
  const key=["pk","live","fixture"].join("_");
  for(const config of [{},{manual:false,autopay:true},{manual:"true",autopay:true}]){
    const session=portalSession({key,...config});
    assert.equal(session.autopay,false);
    assert.equal(checkoutAction(session,row),"");
  }
  for(const autopay of [true,false]){
    const session=portalSession({key,manual:true,autopay});
    assert.equal(session.autopay,autopay);
    assert.equal(checkoutAction(session,row),"Pay now");
  }
  assert.throws(()=>portalSession({key:"invalid",manual:true}));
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

test("the production bootstrap ignores the emulator, wrong origin and wrong project",async t=>{
  const {EMULATOR_TEST,location}=globalThis;
  t.after(()=>{Object.assign(globalThis,{EMULATOR_TEST,location});});
  const app={options:{projectId:"siteyeti-327f1"}};
  globalThis.EMULATOR_TEST=true;
  globalThis.location={origin:"https://siteyeti.dev"};
  assert.equal(await productionPayments(app),undefined);
  globalThis.EMULATOR_TEST=false;
  assert.equal(await productionPayments({options:{projectId:"demo-siteyeti"}}),undefined);
  globalThis.location={origin:"https://siteyeti.dev",pathname:"/dev/"};
  assert.equal(await productionPayments(app),undefined);
  globalThis.location={origin:"http://localhost"};
  assert.equal(await productionPayments(app),undefined);
});
