import assert from "node:assert/strict";
import test from "node:test";
import {initializeApp,deleteApp} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
import {generate,remind,runReminders} from "../billing-jobs.js";
import {productionStore} from "../stripe-mode.js";
import {issueScheduled} from "../stripe-worker.js";
import {scheduleDefaults,charge,advance,following,noticeFor} from "../billing-core.js";

test("the daily scan skips unnecessary invoice, profile and marker reads on quiet days",async()=>{
  const row={state:"open",clientId:"A".repeat(20),clientSignature:"ok",studioSignature:"ok",
    snapshot:JSON.stringify({due:"2028-02-13"})};
  const docs=[row,{...row,planId:"monthly"},{...row,planId:"pending",settlement:{status:"processing"}}]
    .map((r,i)=>({id:String(i),ref:{},data:()=>r}));
  const reads=[];
  const db={collection:()=>({where:()=>({get:async()=>({docs})})}),doc:key=>key,
    getAll:async(...keys)=>{reads.push(...keys);return [{data:()=>({clientId:row.clientId})}];}};
  await runReminders(db,()=>assert.fail("unexpected notice"),"2028-02-01");
  assert.deepEqual(reads,["billPlans/monthly"]);
});

test("a temporary discount applies exactly once and keeps the tax set by staff",()=>{
  const p={...scheduleDefaults("client","2027-02-28"),cents:5000,discount:1500,tax:350};
  assert.equal(charge(p),3850);
  assert.equal(charge({...p,...advance(p,true)}),5350);
  assert.equal(following(p),"2027-03-28");
  assert.equal(noticeFor({state:"draft"},p,p.next),undefined);
});

test("live worker is inert when locked and issues once per day without an admin browser",
  {skip:!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||"")},async()=>{
    const app=initializeApp({projectId:"demo-siteyeti"},"worker-test");
    const local=getFirestore(app);
    try{
      const root=local.collection("workerTests").doc();
      const db=productionStore({projectId:"siteyeti-327f1",doc:path=>root.collection(path.split("/")[0]).doc(path.split("/")[1]),
        collection:name=>root.collection(name),getAll:local.getAll.bind(local),runTransaction:local.runTransaction.bind(local)});
      const date="2028-03-31",marker=db.doc("stripeLiveCursors/issuance");
      await db.doc("clients/example").set({name:"Example",active:true});
      for(const cycle of ["once","monthly"]){
        await db.doc("billPlans/"+cycle).set({...scheduleDefaults("example",date),cycle,name:"Care",
          currency:"USD",description:"",cents:2500,discount:500});
      }
      await issueScheduled({db,manual:false},date);
      assert.equal((await marker.get()).exists,false);
      assert.equal((await db.collection("invoices").get()).size,0);
      const tick=()=>issueScheduled({db,manual:true,autopay:false},date);
      await marker.set({until:Date.now()+60000});
      await tick();
      assert.equal((await db.collection("invoices").get()).size,0);
      await marker.set({until:1});
      await Promise.all([tick(),tick()]);
      await tick();
      assert.deepEqual((await marker.get()).data(),{day:date});
      assert.equal((await db.collection("invoices").get()).size,2);
      assert.equal((await db.collection("billingLog").get()).size,2);
      assert.equal((await db.doc("billPlans/once").get()).data().state,"ended");
      assert.equal((await db.doc("billPlans/monthly").get()).data().next,"2028-04-30");
      assert.equal((await db.doc("invoices/monthly_"+date).get()).data().state,"open");
    }finally{await deleteApp(app);}
  });

test("concurrent backend issuance creates one combined invoice and one reminder",
  {skip:!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||"")},async()=>{
    const app=initializeApp({projectId:"demo-siteyeti"},"combined-billing");
    const db=getFirestore(app);
    try{
      const client=db.collection("clients").doc(),date="2028-01-31";
      await client.set({active:true,name:"Sample",email:"synthetic@example.org"});
      const plan={...scheduleDefaults(client.id,date),name:"Hosting",description:"",currency:"USD",cents:2100};
      for(const [id,patch] of [["a",{}],["b",{cycle:"annual",reminders:"-1,0"}],["c",{currency:"CAD"}],
        ["d",{next:"2028-02-02"}],["e",{state:"paused"}],["f",{cycle:"once"}]]){
        await db.doc("billPlans/combined-"+id).set({...plan,...patch});
      }
      const results=await Promise.all(["a","b","a"].map(k=>generate(db,"combined-"+k,"2028-01-24")));
      assert.equal(results.filter(Boolean).length,1);
      const ref=db.doc("invoices/combined-a_"+date);
      assert.equal(JSON.parse((await ref.get()).data().snapshot).items.length,2);
      assert.equal((await db.doc("invoices/combined-b_"+date).get()).exists,false);
      for(const k of ["a","b","c","d","e","f"])
        assert.equal((await db.doc("billPlans/combined-"+k).get()).data().count,["a","b"].includes(k)?1:0);
      const deliveries=[];
      for(const day of ["2028-01-28","2028-01-30","2028-01-30"])await remind(db,ref,day,email=>deliveries.push(email));
      assert.equal(deliveries.length,2);
    }finally{await deleteApp(app);}
  });

test("scheduled issuance is idempotent and notices respect client preferences and payment state",
  {skip:!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||"")},async()=>{
    const app=initializeApp({projectId:"demo-siteyeti"},"billing-test");
    const db=getFirestore(app);
    try{
      const profile=db.collection("clients").doc();
      const plan=db.collection("billPlans").doc();
      const date="2028-03-31",pref=profile.collection("preferences").doc("notifications");
      const invoice=db.doc("invoices/"+plan.id+"_"+date);
      await profile.set({name:"Test",active:true,email:"billing@example.com"});
      await plan.set({...scheduleDefaults(profile.id,date),name:"Care",currency:"USD",description:"",cents:2500,discount:500});
      assert.equal(await generate(db,plan.id,"2028-03-23"),false);
      assert.equal(await generate(db,plan.id,"2028-03-24"),true);
      assert.equal(await generate(db,plan.id,"2028-03-24"),false);
      assert.equal((await plan.get()).data().next,"2028-04-30");
      const item=JSON.parse((await invoice.get()).data().snapshot).items[0];
      assert.equal(item.discount.value,"5.00");
      const messages=[];
      const send=async(email,key)=>messages.push({email,key});
      await pref.set({emailEnabled:false});
      await remind(db,invoice,"2028-03-28",send);
      assert.equal(messages.length,0);
      await pref.set({emailEnabled:true});
      await remind(db,invoice,date,send);
      await remind(db,invoice,date,send);
      assert.equal(messages.length,1);
      assert(messages[0].email.text.includes("/"+profile.id+"/billing"));
      const stale=await invoice.get();
      await invoice.update({state:"paid"});
      await remind(db,invoice,"2028-04-03",send,stale);
      await remind(db,invoice,"2028-04-03",send);
      assert.equal(messages.length,1);
    }finally{await deleteApp(app);}
  });
