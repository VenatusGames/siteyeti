// Server-only preflight. No browser-supplied environment, amount or authority.
import {HttpsError} from "firebase-functions/v2/https";
import {actorFor,assertOwner,requireThat} from "./stripe-consent.js";
import {invoiceTerms,eligible,terms} from "./test-payment-policy.js";
import {payable} from "./billing-core.js";

const project="siteyeti-dev";
const validId=id=>typeof id==="string"&&/^[a-zA-Z0-9_-]{1,140}$/.test(id);

export function productionProject(db,env){
  requireThat(db.projectId===project&&env.GCLOUD_PROJECT===project&&
    !env.FUNCTIONS_EMULATOR&&!env.FIRESTORE_EMULATOR_HOST&&!env.FIREBASE_AUTH_EMULATOR_HOST&&
    !env.FIREBASE_EMULATOR_HUB,"Billing environment unavailable.");
}

// Internal return values are for the server only. A future writer must
// re-read the source and reserve it transactionally at dispatch.
export async function productionPreflight({db,auth,env},request){
  productionProject(db,env);
  const raw=request.rawRequest;
  requireThat(raw.get("origin")==="https://siteyeti.dev");
  const bearer=/^Bearer (\S+)$/i.exec(raw.get("authorization")||"");
  if(!request.auth?.uid||!bearer)throw new HttpsError("unauthenticated","Sign in to the client portal.");
  let token;
  try{token=await auth.verifyIdToken(bearer[1],true);}
  catch{throw new HttpsError("unauthenticated","Sign in again.");}
  requireThat(token.uid===request.auth.uid&&token.aud===project);
  const actor=actorFor({uid:token.uid,token});
  const {clientId,op,id,revision}=request.data||{};
  requireThat(typeof clientId==="string"&&/^[a-zA-Z0-9]{20}$/.test(clientId));
  assertOwner((await db.doc("clients/"+clientId).get()).data(),actor);
  if(op==="config")return {op,clientId,actor};
  requireThat(validId(id));
  const invoice=["pay","refresh","cancelAction"].includes(op);
  requireThat(invoice||["enroll","refreshSetup","revoke"].includes(op));
  const row=(await db.doc((invoice?"invoices/":"billPlans/")+id).get()).data();
  requireThat(row?.clientId===clientId&&!row.stripeTest);
  const result={op,id,clientId,actor,revision:row.revision};
  if(["pay","cancelAction","enroll"].includes(op))
    requireThat(Number.isSafeInteger(revision)&&revision===row.revision);
  if(op==="pay"){
    requireThat(payable(row)&&(!row.settlement||row.stripeLive===true&&row.settlement.status==="failed"),
      "Payment requires review.");
    return {...result,bill:invoiceTerms(row)};
  }
  if(op==="enroll"){
    requireThat(eligible(row)&&request.data.accept===true);
    // This is a quote only. Never translate test consent into live consent.
    return {...result,plan:terms(row)};
  }
  // Ownership of an invoice or plan alone never authorizes a challenge,
  // revocation or access to a saved method.
  return result;
}

// The server supplies a raw-body Stripe signature verifier. No endpoint
// may acknowledge delivery based on this routing hint alone.
export function productionWebhookHint({db,env,verify},request){
  productionProject(db,env);
  const signature=request.get("stripe-signature");
  requireThat(request.method==="POST"&&Buffer.isBuffer(request.rawBody)&&request.rawBody.length>0&&
    typeof signature==="string"&&signature.length>0);
  let event;
  try{event=verify(request.rawBody,signature);}
  catch{throw new HttpsError("invalid-argument","Invalid webhook signature.");}
  requireThat(event?.livemode===true&&!event.account&&!event.context&&validId(event.id));
  const type=event.type,object=event.data?.object;
  requireThat(typeof type==="string"&&validId(object?.id));
  const refund=type.startsWith("refund.");
  requireThat(object.livemode===true||(refund&&object.livemode===undefined));
  // Shared Stripe accounts can deliver events for other applications.
  // Only a future private mapping lookup can associate an ID with siteYeti.
  if(type.startsWith("payment_intent."))return {eventId:event.id,intent:object.id};
  if(type.startsWith("setup_intent."))return {eventId:event.id,setup:object.id};
  if(type.startsWith("charge.")||refund){
    if(validId(object.payment_intent))return {eventId:event.id,intent:object.payment_intent};
    const charge=object.charge||object.id;
    if(validId(charge))return {eventId:event.id,charge};
  }
  return null;
}
