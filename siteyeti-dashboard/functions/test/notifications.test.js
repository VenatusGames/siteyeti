import {test} from "node:test";
import assert from "node:assert/strict";
import {describeChange,processChange,sendEmail} from "../notifications.js";

const clientId="abcdefghijklmnopqrst";
const client={active:true,email:"person@example.org"};
const time=Date.now();
const room={clientId,active:true,email:client.email};
const reply={staff:true,body:"Hello <b>Sam</b> & team\nYour site is live."};
const invoice={clientId,state:"open",revision:2,snapshot:'{"email":"old@example.org","notes":"PRIVATE"}'};
const proposal={clientId,active:true,state:"sent",revision:2};
const base={kind:"messages",after:reply,clientId,time,eventId:"event-1"};
async function run(change={},state={}) {
  const calls=[];
  await processChange({...base,...change},{
    load:async id=>{
      assert.equal(id,clientId);
      return {client,room,current:change.after??reply,...state};
    },
    send:async(email,key)=>calls.push({email,key})
  });
  return calls;
}
test("staff replies are escaped, correctly addressed and linked to support and settings",async()=>{
  const [{email,key}]=await run();
  assert.deepEqual(email.to,[client.email]);
  assert.ok(email.html.includes("https://siteyeti.dev/portal/#client/"));
  assert.equal(email.from,"siteYeti <notifications@siteyeti.dev>");
  assert.equal(email.reply_to,"vgdevmail@gmail.com");
  assert.ok(email.text.includes(reply.body));
  assert.ok(email.html.includes("&lt;b&gt;Sam&lt;/b&gt; &amp; team<br>"));
  assert.ok(email.text.includes("#client/"+clientId+"/messages"));
  assert.ok(email.html.includes("#client/"+clientId+"/settings"));
  assert.equal(key,(await run())[0].key);
  assert.notEqual(key,(await run({eventId:"event-2"}))[0].key);
  assert.deepEqual(await run({after:{...reply,staff:false}}),[]);
  assert.deepEqual(await run({time:time-24*3600000}),[]);
});
test("current profile, active room, account transfers and opt-out gate delivery",async()=>{
  for(const state of [
    {client:null},{client:{...client,active:false}},{client:{...client,email:""}},
    {client:{...client,email:"first@example.org,second@example.org"}},
    {client:{...client,updated:{toMillis:()=>time+100}}},
    {room:{...room,active:false}},{room:{...room,email:"old@example.org"}},
    {room:{...room,clientId:"elsewhere"}},{preference:{emailEnabled:false}},
    {preference:{emailEnabled:true,updated:{toMillis:()=>time+1}}}
  ]) assert.deepEqual(await run({},state),[]);
  assert.equal((await run({},{preference:{emailEnabled:true,updated:{toMillis:()=>time-1}}})).length,1);
});
test("invoice notices cover issue, studio signature, payment, reopening and withdrawal",async()=>{
  const draft={...invoice,state:"draft"};
  const paid={...invoice,state:"paid"};
  for(const [before,after,pattern] of [
    [draft,invoice,/New invoice/],[invoice,{...invoice,studioSignature:{}},/signed/],
    [invoice,paid,/paid/],[paid,invoice,/reopened/],[invoice,draft,/Portal update/],
    [invoice,undefined,/Portal update/]
  ]){
    const [{email}]=await run({kind:"invoices",before,after},{current:after});
    assert.match(email.subject,pattern);
    assert.doesNotMatch(JSON.stringify(email),/PRIVATE|old@example/);
    if(after===paid){
      assert.match(email.text,/Download your receipt/);
      assert.ok(email.text.includes("/billing"));
    }else assert.ok(email.text.includes("/invoices"));
  }
  assert.equal(describeChange("invoices",null,draft),undefined);
  assert.equal(describeChange("invoices",invoice,{...invoice,clientSignature:{}}),undefined);
  assert.deepEqual(await run({kind:"invoices",after:invoice},{current:paid}),[]);
});
test("proposals skip client actions and automatic draft conversion",async()=>{
  const draft={...proposal,state:"draft",active:false};
  const accepted={...proposal,state:"accepted"};
  assert.ok(describeChange("proposals",draft,proposal));
  assert.ok(describeChange("proposals",proposal,draft));
  assert.equal(describeChange("proposals",null,draft),undefined);
  assert.equal(describeChange("proposals",proposal,accepted),undefined);
  assert.equal(describeChange("proposals",proposal,{...proposal,state:"declined"}),undefined);
  assert.equal(describeChange("proposals",accepted,{...accepted,state:"converted"}),undefined);
});
test("site changes are distinct from routine health checks and all streams respect opt-out",async()=>{
  const site={clientId,active:true,label:"Portal",url:"https://example.org"};
  assert.equal(describeChange("sites",site,{...site,result:"Online"}),undefined);
  assert.ok(describeChange("sites",site,{...site,label:"Updated"}));
  for(const [kind,after] of Object.entries({sites:site,proposals:proposal,invoices:invoice,messages:reply})){
    assert.equal((await run({kind,after})).length,1);
    assert.deepEqual(await run({kind,after},{preference:{emailEnabled:false}}),[]);
  }
});
test("Resend receives an idempotent request and temporary failures are retried by Firebase",async()=>{
  const [{email,key}]=await run();
  await sendEmail(email,key,"test-key",async(url,request)=>{
    assert.equal(url,"https://api.resend.com/emails");
    assert.equal(request.method,"POST");
    assert.equal(request.headers["Idempotency-Key"],key);
    assert.equal(request.headers.Authorization,"Bearer test-key");
    assert.deepEqual(JSON.parse(request.body),email);
    return {ok:true};
  });
  for(const status of [429,503])await assert.rejects(sendEmail(email,key,"test-key",async()=>({status,ok:false})),/temporary/);
});
