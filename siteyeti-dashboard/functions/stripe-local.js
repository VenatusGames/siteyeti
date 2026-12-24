import {getFirestore} from "firebase-admin/firestore";
import {onCall,onRequest,HttpsError} from "firebase-functions/v2/https";
import {onSchedule} from "firebase-functions/v2/scheduler";
import {actorFor,assertOwner,enroll,revoke,syncSetup,requireThat} from "./stripe-consent.js";
import {pay} from "./stripe-payment.js";
import {cancelAction,paymentRef,recover} from "./stripe-settlement.js";
import {applyEvent,cycle,enabled,validId} from "./stripe-worker.js";

const local=/^(127\.0\.0\.1|localhost):[0-9]+$/;
const origin=/^https?:\/\/(127\.0\.0\.1|localhost)(:[0-9]+)?$/;
const region="us-central1";

export function localOnly(env){
  return env.FUNCTIONS_EMULATOR==="true"&&env.GCLOUD_PROJECT==="demo-siteyeti"&&
    local.test(env.FIRESTORE_EMULATOR_HOST)&&local.test(env.FIREBASE_AUTH_EMULATOR_HOST);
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

export const stripeTestCycle=onSchedule({region,schedule:"every 15 minutes",timeZone:"America/New_York",
  maxInstances:1,timeoutSeconds:540},async()=>{
  if(localOnly(process.env))await cycle(await sandbox());
});
