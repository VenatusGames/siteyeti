import test from "node:test";
import assert from "node:assert/strict";
import {transfer,fileAccess,reserve,limits} from "../file-service.js";

const clientId="c".repeat(20),id="f".repeat(20);
const google=email=>({email,email_verified:true,uid:"google",firebase:{sign_in_provider:"google.com"}});
const staff=google("staff@example.invalid"),user=google("client@example.invalid");
const client={active:true,email:user.email,passwordUid:"bound"};
const admins=[staff.email];
function fixture(){
  let now=Date.UTC(2026,10,3);
  const rows=new Map([["clients/"+clientId,{...client}]]),objects=new Map();
  const ref=(id,path)=>({id,path});
  const tx={get:async r=>({data:()=>rows.get(r.path)}),set:(r,v)=>rows.set(r.path,v),
    create:(r,v)=>{assert(!rows.has(r.path));rows.set(r.path,v);},
    update:(r,v)=>Object.assign(rows.get(r.path),v)};
  const db={collection:()=>({doc:()=>{const key=rows.has("clientFiles/"+id)?"g".repeat(20):id;return ref(key,"clientFiles/"+key);}}),
    doc:path=>ref(path.split("/")[1],path),runTransaction:fn=>fn(tx)};
  const bucket={file:path=>({save:async bytes=>objects.set(path,bytes),download:async()=>[objects.get(path)]})};
  const run=(actor,action,params={})=>transfer({admins,db,bucket,clock:()=>now},actor,{action,clientId,
    id:action==="upload"?undefined:id,bytes:Buffer.from("test"),name:"logos.zip",...params});
  return {run,rows,objects,advance:n=>now+=n};
}

test("active verified client or exact bound password login only, verified staff separate",()=>{
  for(const bad of [{...user,email_verified:false},google("other@example.invalid"),{...staff,firebase:{sign_in_provider:"password"}}])
    assert.equal(fileAccess(bad,client,admins),"");
  assert.equal(fileAccess({...user,uid:"bound",firebase:{sign_in_provider:"password"}},client,admins),"client");
  assert.equal(fileAccess(user,{...client,active:false},admins),"");
});
test("file download enforces profile, role and 24h expiry, request and new upload replace old bytes",async()=>{
  const {run,advance,rows,objects}=fixture();
  await assert.rejects(run(user,"upload"));
  await assert.rejects(run(staff,"upload",{name:"../test.pdf"}));
  await assert.rejects(run(staff,"upload",{name:"script.exe"}));
  await run(staff,"upload");
  assert.equal(objects.size,1);
  await assert.rejects(run(user,"withdraw"));
  await assert.rejects(run(user,"request"));
  await assert.rejects(run(google("other@example.invalid"),"download"));
  const other="b".repeat(20);
  rows.set("clients/"+other,client);
  await assert.rejects(run(user,"download",{clientId:other}));
  rows.get("clients/"+clientId).active=false;
  await assert.rejects(run(user,"download"));
  rows.get("clients/"+clientId).active=true;
  advance(86400000-1);
  assert.equal((await run(user,"download")).toString(),"test");
  advance(1);
  await assert.rejects(run(user,"download"),{status:410});
  await run(user,"request");
  await run(user,"request");
  assert.equal(rows.get("clientFiles/"+id).requested,true);
  await run(staff,"upload",{id,bytes:Buffer.from("replacement")});
  assert.equal(rows.get("clientFiles/"+id).requested,false);
  await assert.rejects(run(user,"request"));
  const fresh="g".repeat(20);
  assert.equal((await run(user,"download",{id:fresh})).toString(),"replacement");
  await run(staff,"withdraw",{id:fresh});
  await assert.rejects(run(user,"download",{id:fresh}));
});
test("transfer budgets reserve before object I/O, reset by UTC month and bound bytes and counts",async()=>{
  const {run,rows,objects,advance}=fixture();
  rows.set("fileUsage/2026-11",{upload:limits.upload-1});
  await assert.rejects(run(staff,"upload"),{status:429});
  assert.equal(objects.size,0);
  advance(31*86400000);
  await run(staff,"upload");
  assert.equal(rows.get("fileUsage/2026-12").upload,4);
  rows.set("fileUsage/2026-12",{download:limits.download});
  await assert.rejects(run(user,"download"),{status:429});
  for(const size of [0,-1,limits.size+1,NaN])assert.throws(()=>reserve({},"upload",size));
  assert.throws(()=>reserve({files:limits.files},"upload",1));
  assert.throws(()=>reserve({downloads:limits.downloads},"download",1));
});
