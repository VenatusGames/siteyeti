import assert from "node:assert/strict";
import test from "node:test";
import {affectsPage,frameUpdates,liveRows,mergeFeeRows,pageLists,planningStreams} from "./workspace-data.js";
import {checkInterval,shouldPublish} from "./site-health.js";
import {revenueReport} from "./revenue.js";
import {historyWindow} from "./unread.js";

const time=i=>({toMillis:()=>i,toDate:()=>new Date(2026,0,1,0,0,i)});

test("load admin lists only on demand and repaint when each first arrives",()=>{
  for(const [section,tab,profile,expected] of [
    ["Overview","","",[]],["Products","","",["products"]],
    ["Clients","","",["prospects","clientContacts"]],["Clients","","Work",["prospects","clientContacts","products"]],
    ["Clients","","Overdue",["prospects","clientContacts","autopayRequests"]],
    ["Billing","Transactions","",["products","autopayRequests","activity"]],
    ["Documents","Templates","",["proposalTemplates"]],["Email","","",["emailTemplates"]]
  ]){
    const lists=pageLists(section,tab,profile);
    assert.deepEqual(lists,expected);
    for(const key of lists)assert(affectsPage(key==="activity"?"billingLog":key,section,profile));
  }
});

test("planning reuses live results on short detours and releases unused queries on hide or timeout",t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const visibility=new EventTarget(),starts=[],stops=[],received=[];
  const streams=planningStreams((ref,next,error)=>{
    starts.push({ref,next,error});
    return ()=>stops.push(ref);
  },visibility);
  const open=key=>streams.watch(key,key,value=>received.push(value),assert.fail);
  const leave=open("projects");
  starts[0].next(1);
  leave();
  starts[0].next(2);
  t.mock.timers.tick(60000);
  assert.deepEqual(received,[1]);
  const close=open("projects");
  assert.deepEqual(received,[1,2]);
  assert.equal(starts.length,1);
  open("calendarEvents")();
  t.mock.timers.tick(120001);
  assert.deepEqual(stops,["calendarEvents"]);
  open("pins")();
  visibility.hidden=true;
  visibility.dispatchEvent(new Event("visibilitychange"));
  assert.deepEqual(stops,["calendarEvents","pins"]);
  starts[0].next(3);
  close();
  assert.equal(stops.at(-1),"projects");
  open("projects");
  streams.close();
  starts.at(-1).next(4);
  assert.deepEqual(received,[1,2,3]);
  assert.equal(stops.length,4);
});

test("paged chats keep older messages without duplication and reset on reconnect gaps",()=>{
  const docs=(...ids)=>ids.map(id=>({id}));
  const old=docs(1,2,3,4);
  const next=historyWindow(old,docs(5,4,3),3);
  assert(next.retain);
  assert.deepEqual(next.messages,docs(1,2,3,4,5));
  const gap=historyWindow(next.messages,docs(10,9,8),3);
  assert(!gap.retain);
  assert.deepEqual(gap.messages,docs(8,9,10));
  assert.deepEqual(historyWindow(old,[],3).messages,[]);
});

test("only changed invoices are decoded and recalculated, with independent session caches",()=>{
  const rows=liveRows("invoices");
  let reads=0;
  const invoice=(id,n)=>({id:String(id),data:()=>{
    reads++;
    return {updated:time(n),snapshot:JSON.stringify({items:[{qty:2,rate:n,discount:{value:50}}]})};
  }});
  const initial=rows({docChanges:()=>Array.from({length:1000},(_,i)=>({type:"added",doc:invoice(i,i)}))});
  assert.equal(reads,1000);
  const next=rows({docChanges:()=>[{type:"modified",doc:invoice(5,1001)},{type:"removed",doc:{id:"6"}}]});
  assert.equal(reads,1001);
  assert.equal(next.length,999);
  assert.equal(next[0].amount,100100);
  assert.equal(next[1],initial[0]);
  assert(!next.some(r=>r.id==="6"));
  assert.deepEqual(liveRows("invoices")({docChanges:()=>[]}),[]);
});

test("fee and reopen streams produce the same results as the entire activity log",()=>{
  const entry=(n,target,action,fee=0)=>({id:String(n),target,action,fee,currency:"USD",updated:time(n),clientId:"one"});
  const log=[entry(1,"i","paid",123),entry(2,"j","issued"),entry(3,"i","open"),
    entry(4,"j","paid",90),entry(5,"j","refunded"),entry(6,"k","fee",10),entry(7,"k","open",1)];
  const filtered=mergeFeeRows(log.filter(e=>e.fee>0),log.filter(e=>e.action==="open"));
  assert.equal(filtered.length,5);
  const report=(billingLog,client)=>revenueReport({clients:[],invoices:[],expenses:[],billingLog},"USD","2026-01-31","all",client);
  for(const id of [undefined,"one","two"])assert.deepEqual(report(filtered,id),report(log,id));
  assert.equal(report(filtered).fees,90);
});

test("coalesce simultaneous repaints and cancel queued work when the session ends",()=>{
  let requests=0,pending,paints=[];
  const updates=frameUpdates(keys=>paints.push(keys),fn=>{pending=fn;return ++requests;},()=>pending=null);
  updates.schedule("invoices");
  updates.schedule("invoices");
  updates.schedule("clients");
  assert.equal(requests,1);
  pending();
  assert.deepEqual(paints,[["invoices","clients"]]);
  updates.schedule("expenses");
  updates.clear();
  assert.equal(pending,null);
  assert.equal(paints.length,1);
});

test("unrelated snapshots leave editors alone while affected screens stay live",()=>{
  assert(!affectsPage("invoices","Messages"));
  assert(!affectsPage("expenses","Clients","Messages"));
  assert(!affectsPage("products","Calendar"));
  for(const [key,page,tab] of [["clients","Messages"],["proposals","Documents"],["invoices","Calendar"],
    ["sites","Analytics"],["payments","Billing"],["billingLog","Clients","Overview"],["billPlans","Revenue"],
    ["products","Clients","Work"],["preferences","Settings"],["autopayRequests","Billing"]])
    assert(affectsPage(key,page,tab),[key,page,tab].join(" "));
});

test("five-minute health probes publish changes immediately and stable automatic results hourly",()=>{
  const site={updated:time(0),result:"HTTP 200"};
  let writes=0;
  for(let i=1;i<=12;i++){
    const now=checkInterval*i;
    if(shouldPublish(site,"HTTP 200",true,now)){writes++;site.updated=time(now);}
  }
  assert.equal(writes,1);
  assert(shouldPublish(site,"HTTP 503",true,checkInterval*12+1));
  assert(shouldPublish(site,"HTTP 200",false,checkInterval*13));
  assert(!shouldPublish(site,"HTTP 200",false,checkInterval*12+1));
});
