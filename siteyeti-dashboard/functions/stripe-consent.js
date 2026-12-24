import {createHash,randomUUID} from "node:crypto";
import {FieldValue} from "firebase-admin/firestore";
import {HttpsError} from "firebase-functions/v2/https";
import {eligible,enrollmentText,terms,matchesProfile,sameAgreement,methods} from "./payment-policy.js";
import {mode} from "./stripe-mode.js";

export const now=()=>FieldValue.serverTimestamp();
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

// Use a private customer mapping for each client and mode. Never look up a
// customer by email or reuse another app's customer on the shared account.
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
  tx.set(projection(db,a.clientId,id),{status,label,owner,terms:a.terms,updated:now(),
    accepted:a.accepted||null,activated:a.activated||null,bundle:a.bundle||""});
  tx.create(db.collection(mode(db).prefix+"ConsentHistory").doc(),{planId:id,clientId:a.clientId,
    actor:a.revokedBy||a.actor.uid,version:a.version,status,terms:a.terms,text:a.text,updated:now()});
}

export async function enroll(ctx,input){
  const {db,clientId,actor,stripe}=ctx;
  if(mode(db).live)requireThat(ctx.autopay===true);
  const {id,additional=[]}=input;
  requireThat(input.accept===true&&Array.isArray(additional)&&additional.length<100);
  const selected=[input,...additional];
  requireThat(selected.every(x=>typeof x?.id==="string"&&/^[a-zA-Z0-9_-]{1,110}$/.test(x.id)&&Number.isSafeInteger(x.revision)));
  const ids=selected.map(x=>x.id);
  requireThat(new Set(ids).size===ids.length);
  // Both transactions read every service and prior consent before writing.
  // One SetupIntent and one explicit approval cover the listed plans only.
  async function review(tx){
    const [client,...rows]=await tx.getAll(db.doc("clients/"+clientId),...ids.map(k=>db.doc("billPlans/"+k)),...ids.map(k=>consent(db,k)));
    assertOwner(client.data(),actor);
    const plans=rows.slice(0,ids.length).map(s=>s.data());
    requireThat(plans.every((p,i)=>p?.clientId===clientId&&p.revision===selected[i].revision&&
      eligible(p)&&p.currency===plans[0].currency)&&enrollmentText(plans,mode(db).live)===input.text);
    return {plans,prior:rows.slice(ids.length).map(s=>s.data())};
  }
  const {version,currency}=await db.runTransaction(async tx=>{
    const {plans,prior}=await review(tx);
    requireThat(prior.every(a=>!a||a.status==="revoked"||a.status==="creating"&&Date.now()-a.started>=180000),
      "Setup in progress or already enabled. Check Payment Methods before retrying.");
    const reuse=prior.every(a=>a?.status==="creating"&&a.clientId===clientId&&a.actor.uid===actor.uid&&
      a.text===input.text&&a.version===prior[0].version&&JSON.stringify(a.members||[id])===JSON.stringify(ids));
    const version=reuse?prior[0].version:randomUUID();
    ids.forEach((k,i)=>tx.set(consent(db,k),{actor,clientId,text:input.text,terms:terms(plans[i]),
      members:ids,version,status:"creating",started:Date.now()}));
    return {version,currency:plans[0].currency};
  });
  const customer=await customerFor(ctx);
  const setup=await stripe.setupIntents.create({...optionsFor(currency),customer,usage:"off_session",
    metadata:{scope:mode(db).scope,clientId,planId:id,version}},{idempotencyKey:"sy-enroll-"+version});
  requireThat(setup.livemode===mode(db).live&&setup.customer===customer);
  await db.runTransaction(async tx=>{
    const {plans,prior}=await review(tx);
    requireThat(prior.every(a=>a?.status==="creating"&&a.version===version));
    const bundle=ids.length>1?createHash("sha256").update(version).digest("hex"):"";
    ids.forEach((k,i)=>save(tx,db,k,{actor,customer,clientId,setup:setup.id,version,members:ids,bundle,
      text:input.text,terms:terms(plans[i]),accepted:now()},"pending"));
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
  const ids=before.members||[id];
  const s=await stripe.setupIntents.retrieve(before.setup,{expand:["payment_method"]});
  requireThat(ids.includes(id)&&s.id===before.setup&&s.livemode===mode(db).live&&s.metadata.scope===mode(db).scope&&s.customer===before.customer&&
    s.metadata.version===before.version&&s.metadata.clientId===before.clientId&&s.metadata.planId===ids[0]);
  const pm=s.payment_method;
  if(s.status==="succeeded")requireThat(pm&&pm.customer===s.customer&&pm.livemode===mode(db).live&&
    methods(before.terms.currency).includes(pm.type));
  await db.runTransaction(async tx=>{
    const [client,...docs]=await tx.getAll(db.doc("clients/"+before.clientId),...ids.map(k=>consent(db,k)),...ids.map(k=>db.doc("billPlans/"+k)));
    const records=docs.slice(0,ids.length).map(d=>d.data()),plans=docs.slice(ids.length).map(d=>d.data());
    const pending=a=>a?.version===before.version&&a.status==="pending";
    if(!records.some(pending))return;
    if(event){
      if((await tx.get(event.ref)).exists)return;
      tx.create(event.ref,{updated:now()});
    }
    const valid=records.every((a,i)=>pending(a)&&a.setup===s.id&&a.customer===s.customer&&a.text===before.text&&
      a.clientId===before.clientId&&matchesProfile(client.data(),a.actor)&&eligible(plans[i])&&sameAgreement(plans[i],a.terms))&&
      enrollmentText(plans,mode(db).live)===before.text;
    records.forEach((a,i)=>{
      if(!pending(a))return;
      if(!valid||s.status==="canceled")save(tx,db,ids[i],a,"revoked");
      else if(s.status==="succeeded"){
        const label=pm.type==="card"?pm.card.brand+" •••• "+pm.card.last4:"US bank •••• "+pm.us_bank_account.last4;
        save(tx,db,ids[i],{...a,method:pm.id,activated:now()},"active",label);
      }
    });
  });
}
