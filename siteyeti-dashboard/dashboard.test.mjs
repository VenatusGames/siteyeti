import test from "node:test";
import assert from "node:assert/strict";
import {amounts} from "./amounts.js";
import {probeSite,siteStatus} from "./site-health.js";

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
