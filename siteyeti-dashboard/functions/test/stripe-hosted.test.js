import test from "node:test";
import assert from "node:assert/strict";
import {preflight,testEvent,testKeys,verifyEnvironment} from "../stripe-hosted.js";
const project="siteyeti-dev",clientId="a".repeat(20),uid="synthetic";
test("hosted sandbox refuses other databases, live keys and live events",()=>{
  const db={projectId:project,databaseId:"sandbox"},env={GCLOUD_PROJECT:project};
  verifyEnvironment(db,env);
  for(const patch of [{projectId:"siteyeti-327f1"},{databaseId:"(default)"}])assert.throws(()=>verifyEnvironment({...db,...patch},env));
  assert.throws(()=>verifyEnvironment(db,{...env,FIRESTORE_EMULATOR_HOST:"127.0.0.1:8787"}));
  const keys={key:"sk_test_example",publishable:"pk_test_example",account:"acct_sample"};
  assert.deepEqual(testKeys(JSON.stringify(keys)),keys);
  for(const patch of [{key:"sk_live_example"},{publishable:"pk_live_example"}])assert.throws(()=>testKeys(JSON.stringify({...keys,...patch})));
  const event={id:"evt_fixture",livemode:false,data:{object:{livemode:false}}};
  assert.equal(testEvent(event),event);
  for(const patch of [{livemode:true},{data:{object:{livemode:true}}},{account:"acct_test"}])assert.throws(()=>testEvent({...event,...patch}));
});
test("test checkout binds an active sandbox login, invoice owner and revision",async()=>{
  const req={auth:{uid},data:{op:"pay",id:"bill",revision:3,clientId},rawRequest:{get:k=>k==="origin"?"https://siteyeti.dev":"Bearer example"}};
  const token={uid,aud:project,email:"a".repeat(36)+"@sandbox.siteyeti.invalid",firebase:{sign_in_provider:"password"}};
  const auth={verifyIdToken:async(_,revoked)=>{assert.equal(revoked,true);return token}};
  const bill={clientId,revision:3};
  const db={doc:path=>({get:async()=>({data:()=>path==="invoices/bill"?bill:{active:true,passwordUid:uid}})})};
  const check=()=>preflight(db,auth,req);
  assert.equal((await check()).clientId,clientId);
  for(const patch of [{revision:4},{clientId:"b".repeat(20)},{stripeLive:true}]){
    Object.assign(bill,patch);await assert.rejects(check());Object.assign(bill,{revision:3,clientId,stripeLive:false});
  }
  token.email="a".repeat(36)+"@clients.siteyeti.invalid";
  await assert.rejects(check());
});
