// Node 22.15+ only. Isolate module loading before importing any server code.
import {registerHooks} from "node:module";
import assert from "node:assert/strict";

const unavailable='()=>{throw Error("Offline test only")}';
const modules=new Map([
  ["firebase-functions/params","export const defineSecret="+unavailable],
  ["firebase-admin/app","export const initializeApp="+unavailable+",deleteApp="+unavailable],
  ["firebase-admin/auth","export const getAuth="+unavailable],
  ["firebase-admin/firestore",`
    export const getFirestore=${unavailable};
    export class Timestamp {
      static fromMillis(ms){return new Timestamp(ms)}
      constructor(ms){this.ms=ms}
      toDate(){return new Date(this.ms)}
      toMillis(){return this.ms}
    }
    export const FieldValue={serverTimestamp:()=>Timestamp.fromMillis(Date.now())};
    export const FieldPath={documentId:()=>"__name__"};
  `],
  ["firebase-functions/v2/https",`
    export class HttpsError extends Error {constructor(code,message){super(message);this.code=code}}
    export const onCall=()=>null,onRequest=()=>null;
  `],
  ["firebase-functions/v2/scheduler","export const onSchedule=()=>null"]
]);
registerHooks({resolve(name,ctx,next){
  if(modules.has(name))return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(modules.get(name))};
  if(!/^(node:|file:|\.\.?\/)/.test(name))throw Error("Unexpected external import");
  return next(name,ctx);
}});

export function memory(){
  let sequence=0,tail=Promise.resolve();
  const records=new Map(),versions=new Map();
  function put(path,value){
    records.set(path,value);
    versions.set(path,++sequence);
  }
  function snapshot(path){
    const value=records.get(path),version=versions.get(path);
    return {id:path.split("/").at(-1),exists:value!==undefined,data:()=>value,
      updateTime:{version,isEqual:t=>t.version===version}};
  }
  const doc=path=>({path,id:path.split("/").at(-1),get:async()=>snapshot(path),set:async value=>put(path,value)});
  function collection(name,filter=()=>true,last="",limit=Infinity,end="",desc=false){
    return {
      doc:(id="auto"+(++sequence))=>doc(name+"/"+id),
      where:(field,op,value)=>{
        if(op==="in"){
          assert.equal(field,"__name__");
          return collection(name,(_,id)=>value.includes(id));
        }
        assert.equal(op,"==");
        return collection(name,r=>r[field]===value);
      },
      orderBy:(key,dir)=>{assert.equal(key,"__name__");return collection(name,filter,last,limit,end,dir==="desc");},
      startAfter:id=>collection(name,filter,id),
      endAt:id=>collection(name,filter,last,limit,id),
      limit:n=>collection(name,filter,last,n,end,desc),
      get:async()=>{
        assert.ok(limit<=4,"Unbounded recovery query");
        const keys=[...records.keys()].sort();
        if(desc)keys.reverse();
        const docs=keys.filter(k=>k.startsWith(name+"/")&&!k.slice(name.length+1).includes("/"))
          .map(snapshot).filter(s=>s.id>last&&(!end||s.id<=end)&&filter(s.data(),s.id)).slice(0,limit);
        return {docs,empty:!docs.length};
      }
    };
  }
  const getAll=(...refs)=>Promise.all(refs.map(r=>r.get()));
  async function transaction(fn){
    const writes=new Map();
    const read=ref=>{assert.equal(writes.size,0,"Read after write");return ref.get();};
    const result=await fn({get:read,getAll:(...refs)=>Promise.all(refs.map(read)),
      create:({path},value)=>{assert.ok(!records.has(path)&&!writes.has(path),"Duplicate create "+path);writes.set(path,value);},
      update:({path},value)=>{assert.ok(records.has(path));writes.set(path,{...records.get(path),...value});},
      set:({path},value)=>writes.set(path,value)});
    for(const [path,value] of writes)put(path,value);
    return result;
  }
  function runTransaction(fn){
    const task=tail.then(()=>transaction(fn));
    tail=task.catch(()=>{});
    return task;
  }
  return {doc,collection,getAll,runTransaction,put,read:path=>records.get(path),
    rows:prefix=>[...records].filter(([k])=>k.startsWith(prefix+"/")).map(([,v])=>v)};
}
