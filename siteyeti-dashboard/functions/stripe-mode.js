// Only backend code can select a store. Never derive mode from request data,
// invoice fields, metadata or browser settings.
import {BILLING_PROJECT} from "./stripe-release.js";
const stores=new WeakSet();
const test=Object.freeze({live:false,prefix:"stripeTest",scope:"siteyeti_local_v1",label:"Stripe test",summary:"testAutopay"});
const production=Object.freeze({live:true,prefix:"stripeLive",scope:"siteyeti_live_v1",label:"Stripe",summary:"liveAutopay"});
export const mode=db=>stores.has(db)?production:test;

export function productionStore(firestore){
  if(firestore.projectId!==BILLING_PROJECT)throw Error("Unexpected billing project");
  const db={projectId:firestore.projectId};
  for(const key of ["doc","collection","getAll","runTransaction"])db[key]=firestore[key].bind(firestore);
  stores.add(db);
  return Object.freeze(db);
}
