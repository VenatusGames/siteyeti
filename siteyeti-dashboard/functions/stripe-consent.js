import {createHash,randomUUID} from "node:crypto";
import {FieldValue} from "firebase-admin/firestore";
import {HttpsError} from "firebase-functions/v2/https";
import {eligible,consentText,terms,matchesProfile,sameAgreement,methods} from "./test-payment-policy.js";

export const now=()=>FieldValue.serverTimestamp();
import {mode} from "./stripe-mode.js";
export const scope=mode().scope;
export function requireThat(ok,message="Review the latest billing details and try again."){
  if(!ok)throw new HttpsError("failed-precondition",message);
}
export function assertOwner(profile,actor){
  if(!matchesProfile(profile,actor))throw new HttpsError("permission-denied","Client access required.");
}
export function actorFor(auth){
  const {uid,token}=auth;
  const provider=token.firebase?.sign_in_provider;
  return {uid,provider:provider||"",email:provider==="google.com"&&token.email_verified===true?token.email:""};
}
export function optionsFor(currency){
  // Both intent APIs reject automatic_payment_methods (including allow_redirects)
  // alongside an explicit allowlist. Keep this flow limited to card and USD ACH.
  const allowed=methods(currency);
  return {
    allowed_payment_method_types:allowed,
    ...(allowed.includes("us_bank_account")?
      {payment_method_options:{us_bank_account:{verification_method:"instant"}}}:{})
  };
}

// Random mapping per local Firestore dataset. Never look up a customer by email or
// reuse another app's Stripe customer, even within a shared Stripe sandbox.
export async function customerFor({db,stripe,clientId,actor}){
  const ref=db.doc(mode(db).prefix+"Customers/"+clientId);
  const record=await db.runTransaction(async tx=>{
    const [client,mapping]=await tx.getAll(db.doc("clients/"+clientId),ref);
    assertOwner(client.data(),actor);
    if(mapping.exists)return mapping.data();
    const pending={key:randomUUID()};
    tx.create(ref,pending);
    return pending;
  });
  if(record.id)return record.id;
  const customer=await stripe.customers.create({metadata:{scope:mode(db).scope,clientId,instance:record.key}},
    {idempotencyKey:"sy-customer-"+record.key});
  requireThat(customer.livemode===mode(db).live);
  return db.runTransaction(async tx=>{
    const current=(await tx.get(ref)).data();
    requireThat(current.key===record.key);
    if(current.id)return current.id;
    tx.update(ref,{id:customer.id});
    return customer.id;
  });
}

const projection=(db,c,id)=>db.doc("clients/"+c+"/"+mode(db).summary+"/"+id);
const consent=(db,id)=>db.doc(mode(db).prefix+"Consents/"+id);
function save(tx,db,id,a,status,label=""){
  tx.set(consent(db,id),{...a,status,updated:now()});
  const owner=createHash("sha256").update(a.clientId+"/"+a.actor.uid).digest("hex");
  tx.set(projection(db,a.clientId,id),{status,label,owner,terms:a.terms,updated:now()});
  tx.create(db.collection(mode(db).prefix+"ConsentHistory").doc(),{planId:id,clientId:a.clientId,
    actor:a.revokedBy||a.actor.uid,version:a.version,status,terms:a.terms,text:a.text,updated:now()});
}

export async function enroll(ctx,input){
  const {db,clientId,actor,stripe}=ctx;
  if(mode(db).live)requireThat(ctx.autopay===true);
  const id=input.id;
  const p=(await db.doc("billPlans/"+id).get()).data();
  requireThat(p?.clientId===clientId&&eligible(p)&&p.revision===input.revision&&
    input.accept===true&&consentText(p,mode(db).live)===input.text);
  // Reserve before either provider write. Retry an abandoned identical
  // reservation with its original idempotency key after the callable timeout.
  const version=await db.runTransaction(async tx=>{
    const [client,plan,prior]=await tx.getAll(db.doc("clients/"+clientId),db.doc("billPlans/"+id),consent(db,id));
    assertOwner(client.data(),actor);
    requireThat(plan.data()?.revision===p.revision&&plan.data().clientId===clientId&&
      eligible(plan.data())&&consentText(plan.data(),mode(db).live)===input.text);
    const a=prior.data();
    requireThat(!a||a.status==="revoked"||a.status==="creating"&&Date.now()-a.started>=180000,
      "Setup in progress or already enabled. Check Payment Methods before retrying.");
    const key=a?.status==="creating"&&a.clientId===clientId&&a.actor.uid===actor.uid&&a.text===input.text?
      a.version:randomUUID();
    tx.set(consent(db,id),{actor,clientId,text:input.text,terms:terms(p),version:key,status:"creating",started:Date.now()});
    return key;
  });
  const customer=await customerFor(ctx);
  const setup=await stripe.setupIntents.create({...optionsFor(p.currency),customer,usage:"off_session",
    metadata:{scope:mode(db).scope,clientId,planId:id,version}},{idempotencyKey:"sy-enroll-"+version});
  requireThat(setup.livemode===mode(db).live&&setup.customer===customer);
  await db.runTransaction(async tx=>{
    const [client,plan,prior]=await tx.getAll(db.doc("clients/"+clientId),db.doc("billPlans/"+id),consent(db,id));
    assertOwner(client.data(),actor);
    requireThat(plan.data()?.revision===p.revision&&consentText(plan.data(),mode(db).live)===input.text&&
      eligible(plan.data())&&plan.data().clientId===clientId);
    requireThat(prior.data()?.status==="creating"&&prior.data().version===version);
    save(tx,db,id,{actor,customer,clientId,setup:setup.id,version,text:input.text,terms:terms(p),accepted:now()},"pending");
  });
  return {clientSecret:setup.client_secret};
}

export async function revoke({db,clientId,actor},id){
  return db.runTransaction(async tx=>{
    const [client,record]=await tx.getAll(db.doc("clients/"+clientId),consent(db,id));
    assertOwner(client.data(),actor);
    const a=record.data();
    requireThat(a?.clientId===clientId);
    if(a.status!=="revoked"){
      const {method,...prior}=a;
      save(tx,db,id,{...prior,revokedBy:actor.uid},"revoked");
    }
    return {status:"revoked"};
  });
}

// Retrieve fresh state for both webhook delivery and reconciliation. A revoked
// or superseded enrollment can never be reactivated by an old event.
export async function syncSetup({db,stripe},id,event){
  const before=(await consent(db,id).get()).data();
  if(before?.status!=="pending"||event&&event.objectId!==before.setup)return;
  const s=await stripe.setupIntents.retrieve(before.setup,{expand:["payment_method"]});
  requireThat(s.id===before.setup&&s.livemode===mode(db).live&&s.metadata.scope===mode(db).scope&&s.customer===before.customer&&
    s.metadata.version===before.version&&s.metadata.clientId===before.clientId&&s.metadata.planId===id);
  const pm=s.payment_method;
  if(s.status==="succeeded")requireThat(pm&&pm.customer===s.customer&&pm.livemode===mode(db).live&&
    methods(before.terms.currency).includes(pm.type));
  await db.runTransaction(async tx=>{
    const [record,plan,client]=await tx.getAll(consent(db,id),db.doc("billPlans/"+id),db.doc("clients/"+before.clientId));
    const a=record.data();
    if(a?.version!==before.version||a.status!=="pending")return;
    if(event){
      if((await tx.get(event.ref)).exists)return;
      tx.create(event.ref,{updated:now()});
    }
    const p=plan.data();
    if(!eligible(p)||!matchesProfile(client.data(),a.actor)||!sameAgreement(p,a.terms)||
      consentText(p,mode(db).live)!==a.text||s.status==="canceled"){
      save(tx,db,id,a,"revoked");
    }else if(s.status==="succeeded"){
      const label=pm.type==="card"?pm.card.brand+" •••• "+pm.card.last4:"US bank •••• "+pm.us_bank_account.last4;
      save(tx,db,id,{...a,method:pm.id,activated:now()},"active",label);
    }
  });
}
