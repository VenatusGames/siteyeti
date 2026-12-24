import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {initializeTestEnvironment,assertFails} from "@firebase/rules-unit-testing";
import {collection,doc,getDoc,getDocs,setDoc,updateDoc,serverTimestamp} from "firebase/firestore";
import {changeServiceStatus,serviceSchedule} from "./service-status.js";
import {scheduleDefaults,due} from "./functions/billing-core.js";
import {billGroups} from "./functions/group-billing.js";

const clientId="S".repeat(20);
const item={id:"invoice_initial_1",kind:"service",invoiceId:"initial",invoiceNumber:"Initial",status:"active",
  billing:"monthly",name:"Hosting",details:"",currency:"USD",rate:2400,units:1000,paidCents:2400,
  productId:"",started:"2027-02-01",free:false,revision:1};
const plan={...scheduleDefaults(clientId,"2027-03-01"),id:item.id,source:"initial",name:"Hosting",description:"",currency:"USD",cents:2400};
const invoice={id:"initial",state:"paid",clientId};
const grouped={...invoice,planId:"first",snapshot:JSON.stringify({items:[{},{}],schedules:[
  {id:"first",cycle:"monthly",first:true},{id:"second",cycle:"monthly",first:true}]})};
const plans=["first","second"].map(id=>({...plan,id,source:""}));

test("the service uses its exact invoice line, never its name or the combined bill anchor",()=>{
  const lookup=(row,billPlans)=>serviceSchedule({invoices:[row],billPlans},clientId,item);
  assert.equal(lookup(invoice,[...plans,plan]),plan);
  assert.equal(lookup(grouped,plans),plans[1]);
  assert.equal(lookup(invoice,plans),null);
  assert.throws(()=>lookup(grouped,[plans[0]]));
  assert.throws(()=>lookup(invoice,[{...plan,clientId:"other"}]));
  assert.throws(()=>lookup({...invoice,clientId:"other"},[plan]));
  assert.throws(()=>lookup(invoice,[{...plan,source:"other"}]));
  assert.throws(()=>serviceSchedule({},clientId,{...item,invoiceId:"",billing:"once"}));
});

test("only admins can suspend, resume or atomically terminate one grouped service",{
  skip:!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||"")
},async()=>{
  const env=await initializeTestEnvironment({projectId:"demo-siteyeti",firestore:{rules:readFileSync(new URL("./firestore.rules",import.meta.url),"utf8")}});
  try{
    const login=email=>env.authenticatedContext(email,{email,email_verified:true,firebase:{sign_in_provider:"google.com"}}).firestore();
    const uid="jacksweikert@gmail.com",db=login(uid),client={id:clientId},ctx={db,uid,client};
    const path="clients/"+clientId+"/work/"+item.id;
    const read=async path=>(await getDoc(doc(db,path))).data();
    const current=async()=>({...await read(path),id:item.id});
    await env.withSecurityRulesDisabled(async seed=>{
      const store=seed.firestore();
      const put=(path,{id,...fields})=>setDoc(doc(store,path),{...fields,updated:serverTimestamp(),by:uid});
      await put("clients/"+clientId,{name:"Sample"});
      await put("invoices/initial",grouped);
      await put(path,item);
      for(const p of plans)await put("billPlans/"+p.id,p);
    });
    const other="client@example.org";
    await assertFails(changeServiceStatus({db:login(other),uid:other,client},item,"ended",plans[1]));
    await changeServiceStatus(ctx,item,"paused",plans[1]);
    assert.equal((await current()).status,"paused");
    assert.equal(due(await read("billPlans/second"),plan.next),true);
    await changeServiceStatus(ctx,await current(),"active",plans[1]);
    assert.equal((await current()).status,"active");
    await updateDoc(doc(db,"billPlans/second"),{revision:2,state:"paused",by:uid,updated:serverTimestamp()});
    await assert.rejects(changeServiceStatus(ctx,await current(),"ended",plans[1]),/changed/);
    assert.equal((await current()).status,"active");
    await changeServiceStatus(ctx,await current(),"ended",{...plans[1],revision:2,state:"paused"});
    assert.equal((await current()).status,"ended");
    const next=await Promise.all(plans.map(async p=>({...await read("billPlans/"+p.id),id:p.id})));
    assert.equal(next[1].state,"canceled");
    assert.deepEqual(billGroups(next.filter(p=>due(p,plan.next))).flat().map(p=>p.id),["first"]);
    assert.equal((await read("invoices/initial")).snapshot,grouped.snapshot);
    const log=(await getDocs(collection(db,"billingLog"))).docs.map(d=>d.data()).filter(e=>e.target==="second");
    assert.equal(log.length,1);
    assert.equal(log[0].action,"canceled");

    // A direct purchase generates a plan with the same ID as its work record.
    const direct={...item,id:"invoice_direct_0",invoiceId:"direct"};
    const renewal={...plan,id:direct.id,source:"direct"};
    const manual={...item,id:"product_host",productId:"host"};
    for(const field of ["invoiceId","invoiceNumber","paidCents"])delete manual[field];
    const separate={...plans[0],id:"separate"};
    await env.withSecurityRulesDisabled(async seed=>{
      const store=seed.firestore();
      const put=(path,{id,...fields})=>setDoc(doc(store,path),{...fields,updated:serverTimestamp(),by:uid});
      await put("invoices/direct",invoice);
      for(const s of [direct,manual])await put("clients/"+clientId+"/work/"+s.id,s);
      for(const p of [renewal,separate])await put("billPlans/"+p.id,p);
    });
    await assert.rejects(changeServiceStatus(ctx,direct,"ended",null),/changed/);
    await changeServiceStatus(ctx,direct,"ended",renewal);
    assert.equal((await read("billPlans/"+renewal.id)).state,"canceled");
    await changeServiceStatus(ctx,manual,"ended",null,separate);
    assert.equal((await read("billPlans/separate")).state,"canceled");
    assert.equal((await read("billPlans/first")).state,"active");
  }finally{await env.cleanup();}
});
