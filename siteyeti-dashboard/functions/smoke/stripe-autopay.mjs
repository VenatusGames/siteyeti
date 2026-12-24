// Deliberately outside test discovery. No Firebase app, scheduler or notification
// handler is started. Only the explicit direct invocation below can run this file.
import {randomUUID} from "node:crypto";
import {pathToFileURL} from "node:url";

const projectId="demo-siteyeti";
const amount=100;
let stage="opt-in";
function check(ok){
  if(!ok)throw new Error("Smoke check failed");
}

function preflight(){
  check(process.argv.length===3&&process.argv[2]==="--run-one-stripe-test-payment");
  const env=process.env;
  check(!env.NODE_TEST_CONTEXT&&!env.NODE_DEBUG&&!env.DEBUG&&!env.GRPC_TRACE&&
    !env.NODE_DEBUG_NATIVE&&!env.NODE_OPTIONS&&process.execArgv.length===0&&
    env.NODE_TLS_REJECT_UNAUTHORIZED!=="0");
  stage="project guard";
  check(env.GCLOUD_PROJECT===projectId&&
    (env.GOOGLE_CLOUD_PROJECT===undefined||env.GOOGLE_CLOUD_PROJECT===projectId)&&
    !env.FIREBASE_CONFIG&&!env.FUNCTIONS_EMULATOR&&!env.GOOGLE_APPLICATION_CREDENTIALS);
  stage="emulator guard";
  const host=env.FIRESTORE_EMULATOR_HOST;
  const match=/^127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(host);
  check(match&&Number(match[1])<=65535);
  stage="test key guard";
  const key=env.STRIPE_TEST_SECRET_KEY;
  check(typeof key==="string"&&/^sk_test_[a-zA-Z0-9]{16,256}$/.test(key));
  return {host,key};
}

// Restrict the payment path to this run's verified test customer, saved fixture
// and one invoice. Any additional attempt fails before another Stripe write.
function singlePayment(api,customer,method,id,clientId){
  let created=false,confirmed=false,intentId;
  const paymentIntents={
    async create(fields,options){
      check(!created&&fields.customer===customer&&fields.amount===amount&&fields.currency==="usd"&&
        !fields.confirm&&!fields.payment_method&&fields.metadata.invoiceId===id&&
        fields.metadata.clientId===clientId&&options?.idempotencyKey);
      created=true;
      const pi=await api.paymentIntents.create(fields,options);
      check(pi.livemode===false&&pi.customer===customer&&pi.amount===amount&&pi.currency==="usd");
      intentId=pi.id;
      return pi;
    },
    async confirm(target,fields,options){
      check(!confirmed&&intentId&&target===intentId&&fields.off_session===true&&
        fields.payment_method===method&&!fields.confirmation_token&&options?.idempotencyKey);
      confirmed=true;
      const pi=await api.paymentIntents.confirm(target,fields,options);
      check(pi.livemode===false&&pi.id===intentId);
      return pi;
    },
    async retrieve(target,params){
      check(intentId&&target===intentId);
      return api.paymentIntents.retrieve(target,params);
    }
  };
  return {paymentIntents,confirmedId:()=>confirmed&&intentId};
}

async function run(){
  const {host,key}=preflight();
  stage="local imports";
  const {Firestore}=await import("firebase-admin/firestore");
  const {default:Stripe}=await import("stripe");
  const {scheduleDefaults,businessDate,invoiceKey,following}=await import("../billing-core.js");
  const {generate}=await import("../billing-jobs.js");
  const {consentText}=await import("../test-payment-policy.js");
  const {enroll,syncSetup,revoke}=await import("../stripe-consent.js");
  const {pay}=await import("../stripe-payment.js");
  const {syncPayment}=await import("../stripe-settlement.js");

  stage="isolated Firestore";
  const databaseId="smoke-"+randomUUID();
  const db=new Firestore({projectId,databaseId,host,ssl:false,preferRest:false});
  try{
    check(db.projectId===projectId&&db.databaseId===databaseId);
    const client=db.collection("clients").doc(),plan=db.collection("billPlans").doc();
    const clientId=client.id;
    const actor={uid:"synthetic-"+clientId,provider:"password"};
    const today=businessDate();
    const p={...scheduleDefaults(clientId,today),name:"Synthetic monthly hosting",description:"",
      currency:"USD",cents:125,discount:25,notice:0,reminders:""};
    const id=invoiceKey({...p,id:plan.id});
    const consent=db.doc("stripeTestConsents/"+plan.id);
    const batch=db.batch();
    batch.create(client,{name:"Synthetic smoke client",active:true,passwordUid:actor.uid});
    batch.create(plan,p);
    await batch.commit();
    check((await plan.get()).data()?.clientId===clientId);

    stage="sandbox setup";
    const api=new Stripe(key,{maxNetworkRetries:0,telemetry:false,timeout:20000});
    const ctx={db,stripe:api,clientId,actor};
    // Discard the returned client secret. Confirmation uses only the SetupIntent ID.
    await enroll(ctx,{id:plan.id,revision:p.revision,text:consentText(p),accept:true});
    try{
      const pending=(await consent.get()).data();
      check(pending?.status==="pending"&&pending.clientId===clientId&&pending.actor.uid===actor.uid);
      stage="Visa fixture";
      const setup=await api.setupIntents.confirm(pending.setup,{payment_method:"pm_card_visa"},
        {idempotencyKey:"smoke-setup-"+databaseId});
      check(setup.livemode===false&&setup.status==="succeeded"&&setup.customer===pending.customer&&
        setup.usage==="off_session"&&setup.id===pending.setup);
      await syncSetup(ctx,plan.id);
      const active=(await consent.get()).data();
      check(active.status==="active"&&active.customer===pending.customer&&active.method&&
        active.method===setup.payment_method&&active.version===pending.version);

      stage="invoice generation";
      check(businessDate()===today&&await generate(db,plan.id,today));
      const stripe=singlePayment(api,active.customer,active.method,id,clientId);
      const worker={db,stripe,clientId,enabled:async a=>a.uid===actor.uid&&a.provider===actor.provider};
      stage="off-session payment";
      const result=await pay(worker,{id});
      check(result?.status==="paid"&&stripe.confirmedId());

      stage="duplicate suppression and reconciliation";
      check(await pay(worker,{id})===undefined);
      check((await syncPayment(worker,id))?.status==="paid");
      const [bill,mapping,next]=await db.getAll(db.doc("invoices/"+id),db.doc("stripeTestInvoices/"+id),plan);
      check(bill.data()?.state==="paid"&&bill.data().paidAt&&bill.data().settlement.status==="paid");
      const link=mapping.data();
      check(link?.auto===true&&link.phase==="paid"&&link.amount===amount&&link.currency==="usd"&&
        link.intent===stripe.confirmedId()&&link.customer===active.customer&&link.version===active.version);
      check(next.data().count===1&&next.data().next===following(p)&&next.data().discount===0);
      const log=await db.collection("billingLog").where("target","==",id).get();
      const paid=log.docs.map(d=>d.data()).filter(d=>d.action==="paid");
      check(paid.length===1&&paid[0].amount===amount&&paid[0].clientId===clientId);
      const work=await client.collection("work").get();
      check(work.size===1&&work.docs[0].data().paidCents===amount&&work.docs[0].data().billing==="monthly");

      stage="sandbox charge count";
      const charges=await api.charges.list({customer:active.customer,limit:2});
      const charge=charges.data[0];
      check(!charges.has_more&&charges.data.length===1&&charge.livemode===false&&charge.paid===true&&
        charge.status==="succeeded"&&charge.payment_intent===link.intent&&charge.payment_method===active.method&&
        charge.customer===active.customer&&charge.amount===amount&&charge.currency==="usd");
    }finally{
      // Revoke only this local authorization. Never delete shared data or issue a refund.
      await revoke(ctx,plan.id);
    }
  }finally{
    await db.terminate();
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    await run();
    console.log("PASS · One USD 1.00 test autopay, one paid ledger entry, one monthly advance.");
  }catch{
    // Never emit exception messages, request headers, stack traces or SDK objects.
    console.error("STOP · "+stage+". No automatic retry. Check the sandbox before running again.");
    process.exitCode=1;
  }
}
