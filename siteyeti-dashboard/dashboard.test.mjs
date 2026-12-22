import test from "node:test";
import assert from "node:assert/strict";
import {amounts} from "./amounts.js";
import {probeSite,siteStatus} from "./site-health.js";
import {portalPage,portalSections} from "./portal.js";
import {loginError} from "./credentials.js";

test("login help distinguishes service failures without exposing credentials or account existence",()=>{
  const message=code=>loginError({code,message:"private detail"},"sample");
  assert.equal(message("auth/user-not-found"),message("auth/wrong-password"));
  assert.equal(message("auth/invalid-credential"),message("auth/wrong-password"));
  assert.match(message("auth/too-many-requests"),/wait/);
  assert.match(message("unavailable"),/connection/);
  assert.match(message("permission-denied"),/permission-denied/);
  assert.match(loginError({code:"auth/invalid-credential"},"sample "),/space/);
  assert.doesNotMatch(message("private detail"),/private detail/);
});

test("client dashboard separates review, history and empty analytics by site",()=>{
  const snapshot=JSON.stringify({number:"P-1",items:[{name:"Hosting",qty:1,rate:150,billing:"quarterly"},{name:"Design",qty:1,rate:250,required:true},{name:"Training",qty:1,free:true}]});
  const ctx={escapeText:v=>String(v??""),price:n=>"$"+n/100,arrowOut:"",sites:()=>"",data:{
    clients:[{name:"Sample"}],invoices:[],
    sites:[{id:"a",label:"First",url:"https://one.example/",result:"HTTP 404"},
           {id:"b",label:"Second",url:"https://two.example/",result:"HTTP 200"}],
    proposals:[{id:"one",state:"sent",snapshot},{id:"two",state:"declined",snapshot},{id:"three",state:"converted",choices:"DA",snapshot}]
  }};
  assert.deepEqual(portalSections,["Overview","Sites","Analytics","Proposals","Invoices","Messages"]);
  const offers=portalPage(ctx,"Proposals");
  assert.match(offers,/#proposal\/one" aria-label="Review proposal P-1/);
  assert.match(offers,/Past proposals.*#proposal\/two" aria-label="View proposal P-1 · Declined/);
  assert.match(offers,/No invoice created/);
  const approved=offers.split('#proposal/three')[1];
  assert.doesNotMatch(approved,/Hosting/);
  assert.match(approved,/Design.*Training.*Free.*Approved total.*\$250/s);
  const overview=portalPage(ctx,"Overview");
  assert.match(overview,/offer-tile sent.*Hosting.*\$150\/quarter.*All items.*\$400/s);
  assert.doesNotMatch(overview,/#proposal\/(two|three)/);
  const analytics=portalPage(ctx,"Analytics","b");
  assert.match(analytics,/two.example.*Online · 200/);
  assert.doesNotMatch(analytics,/HTTP 404/);
  assert.match(analytics,/Analytics coming soon/);
  assert.match(portalPage(ctx,"Messages"),/id="compose"/);
});

test("first bill discounts stay separate from tax-inclusive renewals",()=>{
  const bill=amounts({tax:10,discount:{type:"fixed",value:30},items:[
    {qty:1,rate:100},
    {qty:2,rate:5,billing:"monthly"},
    {qty:1,rate:100,billing:"quarterly",discount:{type:"percent",value:10}},
    {qty:1,rate:200,billing:"annual"},
    {qty:1,rate:80,billing:"annual",free:true}
  ]});
  assert.equal(bill.total,40700);
  assert.equal(bill.once,10000);
  assert.deepEqual(bill.cycles.map(c=>[c.key,c.renewal]),[
    ["monthly",1100],["quarterly",9900],["annual",22000]
  ]);
  assert.deepEqual(amounts({items:[{qty:1,rate:10}]}).cycles,[]);
});

test("status checks distinguish confirmed HTTP codes from hidden and failed responses",async()=>{
  const url="https://example.test/";
  const probe=request=>probeSite(url,request).then(siteStatus);
  assert.deepEqual(await probe(async()=>({status:503})),["HTTP 503","bad"]);
  assert.deepEqual(await probe(async(_,options)=>{
    if(options.mode==="cors")throw new TypeError("CORS");
    return {type:"opaque",status:0};
  }),["Reachable","open"]);
  assert.deepEqual(await probe(async()=>{throw new TypeError("connection failed")}),["Unreachable","bad"]);
  assert.deepEqual(await probe(async()=>{throw new DOMException("timeout","TimeoutError")}),["Timed out","bad"]);
  assert.deepEqual(await probe(async(_,options)=>({status:options.method==="HEAD"?405:200})),["Online · 200","ok"]);
});
