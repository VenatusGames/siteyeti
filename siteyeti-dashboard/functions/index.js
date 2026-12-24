import {initializeApp} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
import {defineSecret} from "firebase-functions/params";
import {onDocumentWritten,onDocumentCreated} from "firebase-functions/v2/firestore";
import {processChange,sendEmail} from "./notifications.js";
import {onSchedule} from "firebase-functions/v2/scheduler";
import {runBilling,runReminders} from "./billing-jobs.js";

initializeApp();
const db = getFirestore();
const key = defineSecret("RESEND_API_KEY");
const options = {region:"us-central1",secrets:[key],retry:true,maxInstances:3};

function deliver(event,kind,before,after) {
  if(process.env.FUNCTIONS_EMULATOR==="true"||process.env.FIRESTORE_EMULATOR_HOST)return;
  const clientId = kind === "messages" ? event.params.clientId : (after.data() || before.data()).clientId;
  return processChange({
    kind,clientId,before:before?.data(),after:after.data(),eventId:event.id,
    time:after.updateTime?.toMillis() ?? Date.parse(event.time)
  },{
    async load(id) {
      const profile = db.doc("clients/"+id);
      const refs = [profile,profile.collection("preferences").doc("notifications"),after.ref];
      if (kind === "messages") refs.push(db.doc("rooms/"+id));
      const [client,preference,current,room] = await db.getAll(...refs);
      return {client:client.data(),preference:preference.data(),current:current.data(),room:room?.data()};
    },
    send:(email,id)=>sendEmail(email,id,key.value())
  });
}

export const notifyReply = onDocumentCreated({
  ...options,document:"rooms/{clientId}/messages/{messageId}"
},event=>deliver(event,"messages",null,event.data));

function watch(kind) {
  return onDocumentWritten({...options,document:kind+"/{id}"},event=>
    deliver(event,kind,event.data.before,event.data.after));
}
export const notifyInvoice = watch("invoices");
export const notifyProposal = watch("proposals");
export const notifySite = watch("sites");

const daily={region:"us-central1",timeZone:"America/New_York",maxInstances:1,timeoutSeconds:540,retryCount:2};
export const issueBills=onSchedule({...daily,schedule:"10 6 * * *"},()=>runBilling(db));
export const remindBills=onSchedule({...daily,schedule:"0 10 * * *",secrets:[key],
  serviceAccount:"siteyeti-billing@siteyeti-327f1.iam.gserviceaccount.com"},()=>{
  if(process.env.FUNCTIONS_EMULATOR==="true"||process.env.FIRESTORE_EMULATOR_HOST)return;
  return runReminders(db,(email,id)=>sendEmail(email,id,key.value()));
});

export {stripeSandbox,stripeTestWebhook,stripeTestCycle} from "./stripe-local.js";
export {stripeBilling,stripeBillingWebhook,stripeBillingCycle} from "./stripe-production.js";
