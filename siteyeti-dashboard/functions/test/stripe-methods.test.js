import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import {optionsFor,scope} from "../stripe-consent.js";
import {syncPayment} from "../stripe-settlement.js";

// The SDK serializes both fields even though the API rejects the combination.
// Check the final form, including nested fields such as automatic_payment_methods[enabled].
for(const currency of ["USD","EUR"])for(const intent of ["setup_intents","payment_intents"]){
  test(intent+" uses only the currency allowlist · "+currency,async()=>{
    const requests=[];
    const stripe=new Stripe(null,{
      authenticator:async()=>{},telemetry:false,maxNetworkRetries:0,
      httpClient:Stripe.createFetchHttpClient(async(url,init)=>{
        requests.push({path:new URL(url).pathname,body:new URLSearchParams(init.body)});
        return Response.json({livemode:false});
      })
    });
    const options=optionsFor(currency);
    if(intent==="setup_intents")await stripe.setupIntents.create({...options,customer:"cus_mock",usage:"off_session"});
    else await stripe.paymentIntents.create({...options,customer:"cus_mock",currency:currency.toLowerCase(),amount:100});
    assert.deepEqual(requests.map(r=>r.path),["/v1/"+intent]);
    const {body}=requests[0];
    const fields=name=>[...body].filter(([key])=>key.split("[")[0]===name).map(([,value])=>value);
    assert.deepEqual(fields("automatic_payment_methods"),[],"automatic selection conflicts with the explicit allowlist");
    assert.deepEqual(fields("payment_method_types"),[]);
    assert.deepEqual(fields("allowed_payment_method_types"),currency==="USD"?["card","us_bank_account"]:["card"]);
    assert.equal(body.get("payment_method_options[us_bank_account][verification_method]"),currency==="USD"?"instant":null);
    assert.equal(body.has("allow_redirects"),false);
    assert.equal(body.has("return_url"),false);
  });
}

test("only Stripe.js authentication is passed to the portal for pending payments",async()=>{
  const p={clientId:"client",intent:"pi_mock",customer:"cus_mock",instance:"run",
    revision:2,amount:100,currency:"usd",due:"",phase:"action",watch:true,actorUid:"payer"};
  const bill={clientId:p.clientId,state:"open",revision:p.revision,stripeTest:true,
    snapshot:JSON.stringify({currency:"USD",items:[{qty:1,rate:1}]})};
  const mapping={data:()=>p,updateTime:{isEqual:()=>true}};
  const db={doc:()=>({get:async()=>mapping}),
    runTransaction:fn=>fn({getAll:async()=>[mapping,{data:()=>bill}],
      get:async()=>({data:()=>({active:true,passwordUid:p.actorUid})})})};
  for(const type of ["use_stripe_sdk","redirect_to_url","unknown",null]){
    const pi={id:p.intent,status:"requires_action",next_action:type?{type}:null,livemode:false,
      amount:p.amount,currency:p.currency,customer:p.customer,client_secret:"mock",
      metadata:{scope,clientId:p.clientId,invoiceId:"invoice",instance:p.instance}};
    const stripe={paymentIntents:{retrieve:async()=>pi}};
    const result=await syncPayment({db,stripe,clientId:p.clientId,actor:{uid:p.actorUid,provider:"password"}},"invoice");
    assert.deepEqual(result,type==="use_stripe_sdk"?{status:"action",clientSecret:"mock"}:{status:"action"});
  }
});
