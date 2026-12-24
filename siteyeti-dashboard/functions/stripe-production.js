import {getAuth} from "firebase-admin/auth";
import {getFirestore} from "firebase-admin/firestore";
import {onCall,onRequest,HttpsError} from "firebase-functions/v2/https";
import {onSchedule} from "firebase-functions/v2/scheduler";
import {defineSecret} from "firebase-functions/params";
import {productionStore,mode} from "./stripe-mode.js";
import {productionProject,productionPreflight,productionWebhookHint} from "./stripe-gateway.js";
import {enroll,revoke,syncSetup,requireThat} from "./stripe-consent.js";
import {pay} from "./stripe-payment.js";
import {paymentRef,cancelAction,recover} from "./stripe-settlement.js";
import {applyEvent,cycle,enabled} from "./stripe-worker.js";

// Code review is required to register live functions. A key, environment
// variable, client flag or Pages publish alone cannot turn on collection.
import {BILLING_PROJECT,RELEASE} from "./stripe-release.js";
const region="us-central1";
export function permissions(env){
  const manual=env.SITEYETI_MANUAL_PAYMENTS==="enabled";
  return {manual,autopay:manual&&env.SITEYETI_AUTOPAY==="enabled"};
}

export async function dispatch(ctx,request,approved){
  const {db,actor,clientId}=ctx;
  const {op,id,revision}=approved;
  requireThat(mode(db).live&&actor.uid===approved.actor.uid&&clientId===approved.clientId);
  const data=request.data;
  switch(op){
    case "pay":
      requireThat(ctx.manual&&typeof data.token==="string"&&/^ctoken_[a-zA-Z0-9]{1,200}$/.test(data.token));
      return await pay(ctx,{id,revision,token:data.token})||{status:"processing"};
    case "enroll":
      requireThat(ctx.autopay);
      return enroll(ctx,{id,revision,accept:data.accept,text:data.text,additional:data.additional});
    case "refreshSetup":{
      const a=(await db.doc("stripeLiveConsents/"+id).get()).data();
      requireThat(a?.clientId===clientId&&a.actor.uid===actor.uid);
      await syncSetup(ctx,id);
      return {status:"checked"};
    }
    case "revoke":return revoke(ctx,id);
    case "cancelAction":return cancelAction(ctx,id,revision);
    case "refresh":{
      const link=(await paymentRef(db,id).get()).data();
      requireThat(link?.clientId===clientId);
      const result=await recover(ctx,id)||{status:"processing"};
      return ctx.manual?result:{status:result.status};
    }
    default:throw new HttpsError("invalid-argument","Unknown billing operation.");
  }
}

function register(){
  const api=defineSecret("SITEYETI_STRIPE_SECRET");
  const config=defineSecret("SITEYETI_STRIPE_CONFIG");
  const signing=defineSecret("SITEYETI_STRIPE_WEBHOOK_SECRET");
  const options={region,secrets:[api,config],timeoutSeconds:90,maxInstances:3,
    serviceAccount:"siteyeti-billing@"+BILLING_PROJECT+".iam.gserviceaccount.com"};
  const base=()=>{
    const db=getFirestore(),env=process.env;
    productionProject(db,env);
    return {db:productionStore(db),env};
  };
  async function runtime({db,env}){
    const key=api.value(),{account,publishable}=JSON.parse(config.value());
    requireThat(/^rk_live_[A-Za-z0-9]+$/.test(key)&&/^acct_[A-Za-z0-9]+$/.test(account));
    requireThat(/^pk_live_[A-Za-z0-9]+$/.test(publishable));
    const {default:Stripe}=await import("stripe");
    const stripe=new Stripe(key,{apiVersion:"2026-12-16.endive",maxNetworkRetries:1,timeout:15000,telemetry:false});
    const current=await stripe.accounts.retrieve(null);
    requireThat(current.id===account);
    const access=permissions(env);
    if(!current.charges_enabled)access.manual=access.autopay=false;
    return {db,stripe,enabled,publishable,...access};
  }
  const stripeBilling=onCall({...options,cors:"https://siteyeti.dev"},async request=>{
    try{
      const services=base();
      const approved=await productionPreflight({...services,auth:getAuth()},request);
      const {actor,clientId,op}=approved;
      requireThat(await enabled(actor));
      if(op==="revoke")return await revoke({...services,actor,clientId},approved.id);
      const ctx=await runtime(services);
      if(op==="config"){
        return {key:ctx.publishable,manual:ctx.manual,autopay:ctx.autopay};
      }
      return await dispatch({...ctx,actor,clientId},request,approved);
    }catch(error){
      if(error instanceof HttpsError)throw error;
      throw new HttpsError("unavailable","Check Billing before retrying.");
    }
  });
  const stripeBillingWebhook=onRequest({...options,secrets:[api,config,signing]},async(req,res)=>{
    if(req.method!=="POST")return res.sendStatus(405);
    let services,event,hint;
    try{services=base();}catch{return res.sendStatus(503);}
    try{
      const {default:Stripe}=await import("stripe");
      const secret=signing.value();
      if(!secret?.startsWith("whsec_"))return res.sendStatus(503);
      hint=productionWebhookHint({...services,verify:(bytes,signature)=>{
        event=Stripe.webhooks.constructEvent(bytes,signature,secret);
        return event;
      }},req);
    }catch{return res.sendStatus(400);}
    try{
      if(hint)await applyEvent(await runtime(services),event);
      return res.sendStatus(200);
    }catch{return res.sendStatus(500);}
  });
  const stripeBillingCycle=onSchedule({...options,schedule:"every 15 minutes",timeZone:"America/New_York",
    maxInstances:1,timeoutSeconds:540},async()=>{
    try{await cycle(await runtime(base()));}
    catch{throw Error("Billing cycle incomplete. Check payment diagnostics.");}
  });
  return {stripeBilling,stripeBillingWebhook,stripeBillingCycle};
}

export const {stripeBilling,stripeBillingWebhook,stripeBillingCycle}=RELEASE?register():{};
