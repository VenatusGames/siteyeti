import {getAuth} from "firebase-admin/auth";
import {getFirestore} from "firebase-admin/firestore";
import {onCall,onRequest,HttpsError} from "firebase-functions/v2/https";
import {onSchedule} from "firebase-functions/v2/scheduler";
import {defineSecret} from "firebase-functions/params";
import {actorFor,assertOwner,enroll,revoke,syncSetup,requireThat} from "./stripe-consent.js";
import {pay} from "./stripe-payment.js";
import {cancelAction,paymentRef,recover} from "./stripe-settlement.js";
import {applyEvent,cycle,enabled,validId} from "./stripe-worker.js";
import {mode} from "./stripe-mode.js";

const project="siteyeti-dev",origin="https://siteyeti.dev";
export function verifyEnvironment(db,env){
  requireThat(env.GCLOUD_PROJECT===project&&db.projectId===project&&db.databaseId==="sandbox"&&!mode(db).live&&
    !env.FUNCTIONS_EMULATOR&&!env.FIRESTORE_EMULATOR_HOST&&!env.FIREBASE_AUTH_EMULATOR_HOST&&!env.FIREBASE_EMULATOR_HUB);
}
export function testKeys(value){
  const {key,publishable,account}=JSON.parse(value);
  requireThat(/^sk_test_[a-zA-Z0-9]+$/.test(key)&&/^pk_test_[a-zA-Z0-9]+$/.test(publishable)&&/^acct_[a-zA-Z0-9]+$/.test(account));
  return {key,publishable,account};
}
export async function preflight(db,auth,request){
  const raw=request.rawRequest;
  const bearer=/^Bearer (\S+)$/i.exec(raw.get("authorization")||"");
  requireThat(raw.get("origin")===origin&&request.auth?.uid&&bearer);
  const token=await auth.verifyIdToken(bearer[1],true);
  requireThat(token.uid===request.auth.uid&&token.aud===project&&token.firebase?.sign_in_provider==="password"&&
    /^[a-f0-9-]{36}@sandbox\.siteyeti\.invalid$/.test(token.email||""));
  const actor=actorFor({uid:token.uid,token});
  const {clientId,op,id,revision}=request.data||{};
  requireThat(typeof clientId==="string"&&/^[a-zA-Z0-9]{20}$/.test(clientId));
  assertOwner((await db.doc("clients/"+clientId).get()).data(),actor);
  if(op!=="config"){
    const invoice=["pay","cancelAction","refresh"].includes(op);
    requireThat(validId(id)&&(invoice||["enroll","revoke","refreshSetup"].includes(op)));
    const row=(await db.doc((invoice?"invoices/":"billPlans/")+id).get()).data();
    requireThat(row?.clientId===clientId&&!row.stripeLive);
    if(["pay","cancelAction","enroll"].includes(op))requireThat(Number.isSafeInteger(revision)&&revision===row.revision);
  }
  return {actor,clientId};
}
export function testEvent(event){
  requireThat(event?.livemode===false&&!event.account&&!event.context&&validId(event.id)&&
    (event.data?.object?.livemode===false||(event.type?.startsWith("refund.")&&event.data?.object?.livemode===undefined)));
  return event;
}

const config=defineSecret("SITEYETI_SANDBOX_STRIPE"),signing=defineSecret("SITEYETI_SANDBOX_WEBHOOK");
const options={region:"us-central1",timeoutSeconds:90,maxInstances:2,secrets:[config],
  serviceAccount:"siteyeti-sandbox@siteyeti-dev.iam.gserviceaccount.com"};
function database(){
  const db=getFirestore("sandbox");
  verifyEnvironment(db,process.env);
  return db;
}
async function runtime(db){
  const {key,publishable,account}=testKeys(config.value());
  const {default:Stripe}=await import("stripe");
  const stripe=new Stripe(key,{apiVersion:"2026-12-16.endive",maxNetworkRetries:1,timeout:15000,telemetry:false});
  requireThat((await stripe.accounts.retrieve(null)).id===account);
  return {db,stripe,enabled,publishable};
}
export const siteYetiSandboxBilling=onCall({...options,cors:origin},async request=>{
  try{
    const db=database();
    const {actor,clientId}=await preflight(db,getAuth(),request);
    const {op,id,revision,token,accept,text,additional}=request.data;
    if(op==="revoke")return await revoke({db,actor,clientId},id);
    const ctx={...await runtime(db),actor,clientId};
    switch(op){
      case "config":return {key:ctx.publishable,manual:true,autopay:true};
      case "pay":
        requireThat(typeof token==="string"&&/^ctoken_[a-zA-Z0-9]{1,200}$/.test(token));
        return await pay(ctx,{id,revision,token})||{status:"processing"};
      case "enroll":return await enroll(ctx,{id,revision,accept,text,additional});
      case "cancelAction":return await cancelAction(ctx,id,revision);
      case "refresh":{
        requireThat((await paymentRef(db,id).get()).data()?.clientId===clientId);
        return await recover(ctx,id)||{status:"processing"};
      }
      case "refreshSetup":{
        const link=(await db.doc("stripeTestConsents/"+id).get()).data();
        requireThat(link?.clientId===clientId&&link.actor.uid===actor.uid);
        await syncSetup(ctx,id);
        return {status:"checked"};
      }
    }
  }catch(error){
    if(error instanceof HttpsError)throw error;
    throw new HttpsError("unavailable","Unable to verify sandbox billing. Check Billing before retrying.");
  }
});
export const siteYetiSandboxWebhook=onRequest({...options,secrets:[config,signing]},async(req,res)=>{
  if(req.method!=="POST")return res.sendStatus(405);
  let event;
  try{
    const {default:Stripe}=await import("stripe");
    const secret=signing.value();
    if(!secret.startsWith("whsec_"))return res.sendStatus(503);
    event=testEvent(Stripe.webhooks.constructEvent(req.rawBody,req.get("stripe-signature"),secret));
  }catch{return res.sendStatus(400);}
  try{await applyEvent(await runtime(database()),event);return res.sendStatus(200);}
  catch{return res.sendStatus(500);}
});
export const siteYetiSandboxCycle=onSchedule({...options,schedule:"every 15 minutes",timeZone:"America/New_York",maxInstances:1,timeoutSeconds:540},async()=>{
  try{await cycle(await runtime(database()));}
  catch{throw Error("Sandbox cycle incomplete.");}
});
