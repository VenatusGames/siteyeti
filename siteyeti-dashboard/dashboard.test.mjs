import test from "node:test";
import assert from "node:assert/strict";
import {amounts} from "./amounts.js";
import {probeSite,siteStatus} from "./site-health.js";
import {portalPage,portalSections} from "./portal.js";
import {loginError} from "./credentials.js";
import {invoiceCards,invoiceProgress} from "./document-cards.js";
import {expenseSummary,matchingExpenses,nextCharge} from "./expenses.js";
import {revenueReport} from "./revenue.js";
import {filterNotes} from "./planning.js";
import {proposalBadges,proposalPage,needsSignature,convertAccepted} from "./proposals.js";

test("proposal signatures gate approval and legacy conversion, with separate badges and print evidence",()=>{
  const snapshot=JSON.stringify({number:"P1",client:"Aspen",currency:"USD",items:[{name:"Design",qty:1,rate:100,required:true}]});
  const legacy={state:"accepted",choices:"",snapshot,optional:0,count:1,active:true};
  const signed={...legacy,clientSignature:{name:"Taylor & Co",signedAt:{toDate:()=>new Date(2026,11,1)}}};
  const ctx={escapeText:v=>String(v??"").replaceAll("&","&amp;"),price:String,btn:()=>"",data:{clients:[],invoices:[],proposals:[legacy]}};
  for(const state of ["sent","accepted","converted"]){
    const p={...legacy,state};
    assert.equal(needsSignature(p),true);
    assert.match(proposalBadges(p),/Awaiting signature/);
    assert.match(proposalPage({...ctx,review:true},p),/proposal-name.*proposal-consent.*Sign and approve/s);
  }
  for(const state of ["draft","declined"])assert.doesNotMatch(proposalBadges({state}),/signature|Signed/);
  assert.doesNotMatch(proposalPage(ctx,legacy),/Create invoice/);
  convertAccepted(ctx);
  assert.match(proposalPage(ctx,signed),/Approved.*Signed.*Client signature.*Taylor &amp; Co/s);
  assert.doesNotMatch(proposalPage({...ctx,review:true},signed),/proposal-name|Awaiting signature/);
  assert.match(proposalBadges({...signed,state:"converted"}),/Invoiced.*Signed/);
});

test("team notes put pinned plans first and search title, body and editor together",()=>{
  const note=(title,t,pinned=false)=>({title,body:"First draft",editor:"Taylor",pinned,updated:{toMillis:()=>t}});
  const notes=[note("Proposal",1),note("Campaign",2,true),note("Launch",4),note("Review",3,true)];
  assert.deepEqual(filterNotes(notes,"").map(n=>n.title),["Review","Campaign","Launch","Proposal"]);
  assert.deepEqual(filterNotes(notes,"TAylor draft camp"),[notes[1]]);
  assert.equal(filterNotes(notes,"unrelated").length,0);
});

test("net income uses paid amounts excluding tax and separates clients, overhead and currencies",()=>{
  const payment=(date,currency="USD")=>({
    state:"paid",clientId:"client",amount:11000,invoice:{items:[{qty:1,rate:100}],currency,tax:10},
    paidAt:{toDate:()=>date,toMillis:()=>date.getTime()}
  });
  const dec=payment(new Date(2026,11,1));
  const cost={currency:"USD",date:"2026-12-10",clientId:"client",category:"Domain",paid:true,cents:12000};
  const data={clients:[{id:"client",name:"Aspen"}],
    invoices:[dec,payment(new Date(2026,0,31)),payment(new Date(2025,11,31)),{...dec,state:"open"},payment(new Date(2026,11,2),"EUR")],
    expenses:[cost,{...cost,clientId:"",cents:500},{...cost,currency:"EUR"},{...cost,paid:false},{...cost,date:"2026-12-31"}]};
  const report=range=>revenueReport(data,"USD","2026-12-21",range);
  const month=report("month");
  assert.deepEqual([month.revenue,month.collected,month.cost,month.net],[10000,11000,12500,-2500]);
  assert.deepEqual(month.clients.map(c=>[c.name,c.net]),[["Aspen",-2000],["siteYeti overhead",-500]]);
  assert.deepEqual(month.categories,[["Domain",12500]]);
  assert.deepEqual(report("3").months.map(m=>m.net),[0,0,-2500]);
  assert.equal(report("year").net,7500);
  assert.equal(report("all").net,17500);
  assert.equal(report("all").months.length,12);
  assert.equal(revenueReport(data,"USD","2027-01-01","3").months[1].key,"2026-12");
  assert.equal(revenueReport(data,"USD","2027-01-01","year").net,0);
});

test("renewals preserve the original calendar day, including leap years",()=>{
  const due=(date,billing,anchor=31)=>nextCharge({date,billing,anchor});
  assert.equal(due("2026-01-31","monthly"),"2026-02-28");
  assert.equal(due("2026-02-28","monthly"),"2026-03-31");
  assert.equal(due("2027-11-30","quarterly",30),"2028-02-29");
  assert.equal(due("2028-02-29","annual",29),"2029-02-28");
  assert.equal(due("2026-08-31","semiannual"),"2027-02-28");
  assert.equal(due("2026-12-30","weekly"),"2027-01-06");
  assert.equal(due("2026-12-30","once"),"");
});

test("expense filters and totals separate currencies, overhead, actual payments and recurring estimates",()=>{
  const clients=[{name:"Aspen Studio",id:"1",contact:"Sam Taylor",email:"hello@example.test"},{name:"Other",id:"2"}];
  const base={currency:"USD",clientId:"1",name:"example.com",vendor:"Registrar",date:"2026-12-20",billing:"annual",cents:12000,paid:false};
  const rows=[base,{...base,paid:true,date:"2025-12-20"},{...base,billing:"once",paid:true,cents:1500},
    {...base,currency:"EUR"},{...base,clientId:"",billing:"monthly",cents:900},
    {...base,clientId:"2",billing:"quarterly",date:"2027-01-01",cents:3000}];
  const find=(search="",client="",billing="")=>matchingExpenses(rows,clients,"USD",{search,client,billing});
  assert.equal(find("ASPen registrar").length,3);
  assert.equal(find("sam","1","annual").length,2);
  assert.equal(find("hello@example.test").length,3);
  assert.equal(find("","overhead").length,1);
  const totals=expenseSummary(find(),"2026-12-21");
  assert.equal(totals.annual,34800);
  assert.equal(totals.dueNow,12900);
  assert.equal(totals.spent,13500);
  assert.equal(totals.thisMonth,1500);
  assert.equal(expenseSummary(find("","1"),"2026-12-21").annual,12000);
});

test("invoice previews keep drafts and payment controls private and show the correct total",()=>{
  const ctx={today:()=>"2026-12-21",price:n=>"$"+n/100,escapeText:v=>String(v).replaceAll("<","&lt;"),
    btn:(text,action)=>'<button data-action="'+action+'">'+text+'</button>'};
  const invoice={client:"Aspen",number:"INV-10",currency:"USD",due:"2026-12-20",tax:10,
    items:[{name:"<Design>",qty:1,rate:200,billing:"quarterly"},{name:"Training",qty:1,free:true},{name:"Setup",qty:1,rate:50}]};
  const rows=[{invoice,state:"open"},{invoice:{...invoice,number:"INV-11"},state:"paid",paidAt:{toDate:()=>new Date(2026,11,19)}},
    {invoice:{...invoice,number:"Private"},state:"draft"}];
  const admin=invoiceCards(ctx,rows,false);
  assert.match(admin,/Draft/);
  for(const action of ["issue","withdraw-invoice","reopen","delete"])assert.ok(admin.includes('data-action="'+action+'"'));
  assert.doesNotMatch(admin,/Mark paid/);
  const signed={invoice,state:"open",clientSignature:{},studioSignature:{}};
  assert.match(invoiceCards(ctx,[signed],false),/Awaiting payment.*Mark paid/s);
  assert.doesNotMatch(invoiceCards(ctx,[signed],true),/Mark paid|Delete/);
  assert.equal(invoiceProgress({...signed,clientSignature:null},true).canSign,true);
  assert.equal(invoiceProgress({...signed,clientSignature:null},false).canSign,false);
  const client=invoiceCards(ctx,rows,true);
  assert.equal(client.match(/<article/g).length,2);
  assert.match(client,/Unpaid.*Overdue · Dec 20, 2026.*3 items.*&lt;Design>.*\$200\/quarter.*Free.*\$275/s);
  assert.match(client,/Paid Dec 19, 2026/);
  assert.doesNotMatch(client,/Private|Draft|Delete|Mark paid|Mark unpaid|Issue|Edit|<Design>/);
  assert.match(client,/>Sign</);
  assert.match(client,/>View</);
});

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
    proposals:[{id:"one",state:"sent",snapshot},{id:"two",state:"declined",snapshot},{id:"three",state:"converted",clientSignature:{name:"Sam"},choices:"DA",snapshot}]
  }};
  assert.deepEqual(portalSections,["Overview","Sites","Analytics","Proposals","Invoices","Messages"]);
  const offers=portalPage(ctx,"Proposals");
  assert.match(offers,/#proposal\/one" aria-label="Review proposal P-1/);
  assert.match(offers,/Past proposals.*#proposal\/two" aria-label="View proposal P-1 · Declined/);
  assert.match(offers,/No invoice created/);
  const approved=offers.split('#proposal/three')[1];
  assert.match(offers,/Awaiting signature/);
  assert.match(approved,/Invoiced.*Signed/);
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
