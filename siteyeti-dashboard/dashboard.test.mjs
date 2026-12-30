import test from "node:test";
import assert from "node:assert/strict";
import {amounts} from "./amounts.js";
import {clientBalances,isOverdue} from "./client-balances.js";
import {emailClient,demoState} from "./outreach.js";
import {directory,profile} from "./clients.js";
import {contactValues} from "./client-contact.js";
import {probeSite,siteStatus} from "./site-health.js";
import {adminOverview,attentionTasks,pendingSupport,siteWarnings} from "./overview.js";
import {portalPage,clientSections,clientPortals,clientDestination,adminDocumentTabs,clientDocumentTabs,documentQueue} from "./portal.js";
import {loginError,validateNewPassword,changeOwnPassword} from "./credentials.js";
import {invoiceCards,invoiceProgress} from "./document-cards.js";
import {expenseSummary,matchingExpenses,nextCharge} from "./expenses.js";
import {clientFinances,revenueReport,revenuePage,overviewMetrics} from "./revenue.js";
import {filterNotes,planningPreview} from "./planning.js";
import {calendarEntries,frontEvent,monthGrid,reschedule,shiftMonth as shiftCalendarMonth,upcomingEntries} from "./planner.js";
import {transferState} from "./files.js";
import {matchesQuery,searchIndex} from "./list-search.js";
import {unreadCount,chatFolders} from "./unread.js";
import {profileItems,serviceFromProduct} from "./client-work.js";
import {clientAvatar} from "./client-picture.js";
import {templates,terms,contractLibrary,templateSheet} from "./contracts.js";
import {needsContract,needsStudio,latestContract} from "./proposals.js";
import {templateRecord,reusableContent,proposalLibrary,templateAction} from "./proposal-templates.js";
import {signedCards,contractDocument,signedFor,allSigned,signedArchive} from "./signed-contracts.js";

test("Overview keeps creation shortcuts together below the lists and links to a full task view",()=>{
  const data={clients:[],sites:[],proposals:[],invoices:[]};
  const ctx={data,paths:{},btn:(label,action,id)=>label+"|"+action+"|"+id,sites:()=>"",invoiceList:()=>"",escapeText:String};
  const queue={waiting:[],invoiceActions:[]};
  const html=adminOverview(ctx,queue,"",new Map(),true);
  assert.match(html,/View All\|nav\|Needs Attention/);
  assert.match(html,/Site Health.*overview-shortcuts.*New Client\|client-new.*New Proposal\|proposal-new/s);
  assert.doesNotMatch(html,/New Invoice/);
  const tasks=attentionTasks(ctx,queue,new Map(),true,true);
  assert.match(tasks,/task-page.*data-id="Messages".*data-id="Documents".*data-id="Sites"/s);
  assert.doesNotMatch(tasks,/View All\|nav\|Needs Attention/);
});

test("directory tabs show only their profiles, count both groups and preserve portal access",()=>{
  const clients=[{id:"p",name:"Possible",email:"",active:false},{id:"c",name:"Current",active:true}];
  const data={clients,sites:[],invoices:[],prospects:[{id:"p"}]};
  const ctx={data,escapeText:String};
  const current=directory(ctx),potential=directory(ctx,true);
  assert.match(current.tabs,/aria-pressed="true">Clients <span>1<.*aria-pressed="false">Potential Clients <span>1</);
  assert.match(potential.tabs,/aria-pressed="false">Clients <span>1<.*aria-pressed="true">Potential Clients <span>1</);
  assert.match(current.html,/data-record="c".*Portal enabled/);
  assert.doesNotMatch(current.html,/data-record="p"|Potential Client/);
  assert.match(potential.html,/data-record="p".*Potential Client<.*Portal disabled/);
  assert.doesNotMatch(potential.html,/data-record="c"/);
  assert(matchesQuery("potential")(searchIndex("Clients",data).get("p")));
  data.prospects=[];
  assert.match(directory(ctx).html,/data-record="p"/);
  assert.match(directory(ctx,true).html,/No Potential Clients Yet/);
  assert.match(directory(ctx,true).tabs,/Clients <span>2<.*Potential Clients <span>0</);
  assert.equal(clients[0].active,false);
});
test("outreach only associates unambiguous recipients and current published demo versions",()=>{
  const a={id:"a",email:"one@example.org"},b={id:"b",email:""};
  assert.equal(emailClient([a,b]," ONE@example.org "),a);
  assert.equal(emailClient([a,b],"other@example.org","a"),null);
  assert.equal(emailClient([a,b],a.email,"b"),null);
  assert.equal(emailClient([a,b],"other@example.org","b"),b);
  assert.equal(emailClient([a,{...a,id:"c"}],a.email),null);
  const link={version:"v1"};
  assert.equal(demoState(link,link,{...link,active:true}),"Active");
  assert.equal(demoState(link,link,{version:"v2",active:true}),"Locked");
  assert.equal(demoState(link,{version:"v2"},{...link,active:true}),"Version Changed");
  assert.equal(demoState(link,null,null),"Unavailable");
});

test("overview tracks conversations waiting for any staff reply independently of read receipts",()=>{
  const clients=["first","second","third","closed","archived"].map(id=>({id,name:id}));
  const rooms=clients.map(({id})=>({id,clientId:id,active:id!=="closed",archived:id==="archived"}));
  const data={clients,rooms};
  const inbox=new Map(rooms.map(({id},i)=>[id,{count:0,latest:{staff:false,updated:{toMillis:()=>100-i}}}]));
  inbox.get("third").latest.staff=true;
  const status=()=>pendingSupport(data,inbox);
  assert.deepEqual(status().pending.map(row=>row.id),["second","first"]);
  inbox.get("second").latest.staff=true;
  assert.deepEqual(status().pending.map(row=>row.id),["first"]);
  inbox.delete("first");
  assert.equal(status().loading,true);
  inbox.set("first",{latest:null});
  assert.equal(status().loading,false);
  assert.equal(status().pending.length,0);
});

test("company sites are searchable and failures beyond the four recent sites surface on Overview",()=>{
  const sites=["Checking…","HTTP 200","Response · status hidden","HTTP 204","HTTP 503","Timed out"].map((result,i)=>
    ({id:String(i),url:"https://example.org/"+i,result,companyOwned:i===4}));
  const index=searchIndex("Sites",{clients:[],sites});
  assert.equal(matchesQuery("VGDev LLC")(index.get("4")),true);
  assert.equal(matchesQuery("Unassigned")(index.get("4")),false);
  const checks=new Map();
  const warnings=()=>siteWarnings(sites,checks).map(x=>x.site.id);
  assert.deepEqual(warnings(),["4","5"]);
  checks.set("4",{url:sites[4].url,unsaved:"HTTP 200"});
  checks.set("5",{url:sites[4].url,unsaved:"HTTP 200"});
  assert.deepEqual(warnings(),["5"]);
});

test("Overview invoice rows open the right document and preserve payment status",()=>{
  const invoice={client:"A & B",number:"I-1",currency:"USD",due:"2026-04-01",items:[{name:"Test",qty:2,rate:10}]};
  const record={id:"bill",invoice,state:"open",planId:"plan"};
  const view=r=>invoiceCards({compact:true,escapeText:s=>String(s).replaceAll("&","&amp;"),price:String,billingDay:"2026-04-02"},[r],false);
  assert.match(view(record),/data-action="edit" data-id="bill".*A &amp; B.*2000.*Overdue/s);
  assert.match(view({...record,settlement:{status:"processing"}}),/>Processing</);
  assert.match(view({...record,state:"paid"}),/>Paid</);
});

test("Call Support is labeled as coming soon and has no call action",()=>{
  const page=portalPage({data:{clients:[{}]}},"Messages");
  assert.match(page,/<button type="button" class="call-support" disabled>.*Call Support .*Coming Soon/);
  assert.doesNotMatch(page,/tel:/);
  assert.match(page,/id="compose"/);
});

test("only former client chats can move between the inbox and archive",()=>{
  const clients=[{id:"current",active:false}];
  const rooms=[{id:"current",clientId:"current",active:false},{id:"former",clientId:"former",active:false,archivedName:"Old Client"},
    {id:"legacy",email:"past@example.org"},{id:"mismatch",clientId:"current"}];
  assert.deepEqual([...chatFolders({clients,rooms}).former],["former","legacy"]);
  assert.equal(chatFolders({clients,rooms}).archived.size,0);
  rooms.forEach(r=>r.archived=true);
  assert.deepEqual([...chatFolders({clients,rooms}).archived],["former","legacy"]);
  const search=searchIndex("Messages",{clients,rooms});
  assert(matchesQuery("old client")(search.get("former")));
  assert(matchesQuery("past@example.org")(search.get("legacy")));
  rooms[1].archived=false;
  assert.deepEqual([...chatFolders({clients,rooms}).archived],["legacy"]);
  assert.equal(rooms[1].active,false);
});

test("Needs Attention separates the next signer for each proposal, contract and invoice",()=>{
  const proposal={id:"offer",clientId:"one",active:true,state:"sent",contract:{},snapshot:'{"number":"P1"}'};
  const bill={id:"both",clientId:"two",state:"open",amount:900,invoice:{number:"I1"}};
  const data={clients:[{id:"one",name:"First"},{id:"two",name:"Second"}],sites:[],
    proposals:[proposal,{...proposal,id:"withdrawn",active:false},{...proposal,id:"deleted",clientId:"gone"}],
    invoices:[bill,{...bill,id:"paid",state:"paid"},{...bill,id:"pending",settlement:{status:"processing"}},
      {...bill,id:"recurring",planId:"plan"},{...bill,id:"contract",contractId:"signed"}]};
  const render=full=>attentionTasks({data,paths:{},escapeText:String,btn:()=>""},documentQueue(data),new Map(),true,full);
  for(const full of [false,true]){
    const html=render(full);
    assert.match(html,/Admin to Sign<span class="task-count">1<.*data-id="both".*Client to Sign<span class="task-count">2</);
    assert.match(html,/data-action="proposal-open" data-id="offer".*First.*Proposal · P1.*data-action="edit" data-id="both".*Second.*Invoice · I1/);
    assert.doesNotMatch(html,/data-id="(withdrawn|deleted|paid|pending|recurring|contract)"/);
  }
  Object.assign(proposal,{state:"accepted",clientSignature:{}});
  bill.studioSignature={};
  assert.match(render(),/No admin signatures needed.*Client to Sign.*Contract · P1.*Invoice · I1/);
  proposal.clientContractSignature={};
  assert.match(render(),/Admin to Sign.*Contract · P1.*data-id="Invoices".*Client to Sign.*Invoice · I1/);
  proposal.studioContractSignature={};
  bill.clientSignature={};
  assert.match(render(),/No admin signatures needed.*No client signatures needed/);
  assert.equal(documentQueue(data,"two").invoiceActions.includes(bill),true);
});

test("the Documents badge follows a shared proposal through both signatures",()=>{
  const proposal={clientId:"one",active:true,state:"sent",contract:{}};
  const data={proposals:[proposal],invoices:[]};
  const client=()=>documentQueue(data,"one"),admin=()=>documentQueue(data);
  assert.deepEqual(client().counts,{Proposals:1,Invoices:0});
  assert.equal(documentQueue(data,"two").total,0);
  assert.equal(admin().total,0);
  Object.assign(proposal,{state:"accepted",clientSignature:{}});
  assert.equal(client().total,1);
  assert.equal(admin().total,0);
  proposal.clientContractSignature={};
  assert.equal(client().total,0);
  assert.equal(admin().firstTab,"Proposals");
  assert.deepEqual(admin().counts,{Proposals:1,Invoices:0});
  Object.assign(proposal,{studioContractSignature:{},state:"converted"});
  assert.equal(admin().total,0);
  assert.equal(client().total,0);
  data.proposals=[{...proposal,state:"declined"},{...proposal,state:"draft"},
    {...proposal,state:"sent",active:false},{...proposal,state:"accepted",studioContractSignature:null,active:false}];
  assert.equal(admin().total+client().total,0);
});

test("invoice notifications go to missing signers, then the payer, and clear on settlement",()=>{
  const bill={state:"open",clientId:"one",amount:900};
  const data={proposals:[],invoices:[bill]};
  const client=()=>documentQueue(data,"one"),admin=()=>documentQueue(data);
  assert.equal(client().firstTab,"Invoices");
  assert.deepEqual(admin().invoiceActions,[bill]);
  assert.equal(admin().counts.Invoices,1);
  bill.clientSignature={};
  assert.equal(client().total,0);
  assert.equal(admin().total,1);
  bill.studioSignature={};
  assert.deepEqual(admin().invoiceActions,[]);
  assert.equal(admin().total,0);
  assert.equal(client().total,1);
  for(const status of ["processing","void","disputed","refunded","returned","lost","failed","action"]){
    bill.settlement={status};
    assert.equal(client().total,["failed","action"].includes(status)?1:0);
    assert.equal(admin().total,0);
  }
  bill.state="paid";
  assert.equal(client().total,0);
  const scheduled={state:"open",planId:"plan",amount:100,clientId:"one"};
  data.invoices.push(scheduled,{...scheduled,clientId:"two"},{...scheduled,amount:0},
    {...scheduled,state:"draft"},{...scheduled,planId:null,contractId:"signed"});
  data.proposals.push({state:"sent",active:true,clientId:"one"});
  assert.equal(client().total,3);
  assert.equal(client().counts.Invoices,2);
  assert.equal(client().firstTab,"Proposals");
  assert.equal(admin().total,0);
});

test("clients have one proposal and contract tab while admins retain the template library",()=>{
  assert.deepEqual(adminDocumentTabs,["Proposals","Invoices","Signed Documents","Templates"]);
  assert.deepEqual(clientDocumentTabs,["Proposals","Invoices","Signed Documents"]);
  for(const [path,target] of [["proposals","Proposals"],["invoices","Invoices"],["contracts","Signed Documents"],
    ["documents","Documents"],["documents/contracts","Proposals"],["documents/signed-documents","Signed Documents"],
    ["documents/invoices","Invoices"],["documents/proposals","Proposals"],["messages","Messages"],[undefined,"Overview"]]){
    assert.equal(clientDestination(path),target);
  }
});

test("proposal templates carry pricing and terms into a fresh document without client or signature fields",async()=>{
  const offer={id:"private",client:"private",billing:"private",clientId:"private",number:"private",
    notes:"private",email:"private",issue:"private",signatures:{studio:"private"},choices:"private",
    currency:"CAD",tax:"5",discount:{type:"fixed",value:2,label:"Sale",other:"private"},
    items:[{name:"Design",billing:"annual",qty:"2",rate:"100",required:true,client:"private",
      discount:{type:"percent",value:25}},{name:"Setup",qty:"1",rate:"30",free:true,discount:{type:"fixed",value:10}}]};
  const contract={templateId:"default",title:"Scope",body:"Original",signature:"private"};
  const clean=reusableContent(offer);
  assert.equal(clean.notes,"");
  clean.notes="Reusable note";
  const t={id:"sample",...templateRecord(" Package ",clean,contract)};
  assert.doesNotMatch(JSON.stringify(t),/private/);
  assert.equal(t.title,"Package");
  contract.body="Changed";
  assert.equal(t.contract.body,"Original");
  assert.throws(()=>templateRecord(" ",clean,contract),/template name/);
  assert.throws(()=>templateRecord("Demo",{items:[]},contract),/Name each/);
  let options;
  const ctx={data:{proposalTemplates:[t]},edit:(r,p,c,opts)=>{options=opts;},price:String,btn:label=>label,escapeText:String};
  assert.match(proposalLibrary(ctx),/Package.*Contract · Scope.*Design.*UseEditDelete/s);
  await templateAction(ctx,"template-use",t.id);
  assert.equal(options.template,null);
  const copy=reusableContent(options.source,options.fromTemplate);
  assert.equal(copy.notes,"Reusable note");
  assert.equal(copy.items[0].required,true);
  assert.equal(copy.items[1].discount,undefined);
  assert.equal(copy.items[1].free,true);
  assert.equal(amounts(copy).total,amounts(offer).total);
  assert.equal(copy.items[0].billing,"annual");
  await templateAction(ctx,"template-edit",t.id);
  assert.equal(options.template.id,t.id);
});

test("the same client proposal card follows both approvals and the studio countersignature",()=>{
  const contract={title:"Hosting & support",body:"Monthly support"};
  const p={clientId:"one",active:true,state:"sent",contract,snapshot:JSON.stringify({number:"P-7",items:[]})};
  const accepted={...p,state:"accepted",clientSignature:{name:"Taylor"}};
  const data={clients:[{id:"one"}],invoices:[],proposals:[{...p,id:"first"},{...accepted,id:"second"},
    {...accepted,id:"third",clientContractSignature:{name:"Taylor"}},{...p,id:"legacy",contract:null}]};
  const html=portalPage({data,price:String,escapeText:v=>String(v).replaceAll("&","&amp;"),arrowOut:""},"Proposals");
  assert.equal(html.match(/href="#proposal\//g).length,4);
  assert.equal(html.match(/Contract · Hosting &amp; support/g).length,3);
  assert.match(html,/#proposal\/first".*Review.*#proposal\/second".*Sign Contract.*Awaiting VGDev LLC Signature.*#proposal\/third"/s);
  assert.doesNotMatch(html,/contract-tile|\/contract"|Edit Template|Countersign/);
  const cards=proposalList({btn:String,price:String,escapeText:v=>String(v).replaceAll("&","&amp;")},data.proposals,true);
  assert.equal(cards.match(/Contract · Hosting &amp; support/g).length,3);
  assert.equal(cards.match(/proposal-card/g).length,4);
  assert(matchesQuery("hosting")(searchIndex("Proposals",data,true).get("first")));
});

test("template cards and unsaved previews use the branded agreement layout",()=>{
  const h=value=>String(value).replaceAll("<","&lt;");
  const template={id:"custom",title:"Hosting <draft>",body:"1. Scope\n<sample> copy\n\n2. Billing\nMonthly"};
  const library=contractLibrary({data:{contractTemplates:[template]},btn:label=>label,escapeText:h});
  assert.equal(library.match(/template-tile/g).length,2);
  assert.match(library,/Default.*Custom.*2 sections.*Hosting &lt;draft>.*PreviewEditDuplicate/s);
  const preview=templateSheet(h,template,{client:"Aspen",number:"P-10"});
  assert.match(preview,/alpine.svg.*P-10.*siteyeti.svg.*Hosting &lt;draft>.*Aspen.*<h3>1. Scope<\/h3>.*&lt;sample> copy.*Client Signature.*VGDev LLC Signature/s);
  assert.doesNotMatch(preview,/<sample>|Fully signed|Sign Contract/);
});

test("admin archive includes all completed agreements and finds current and signed client identities",()=>{
  const mark=day=>({name:"Signer",signedAt:{toDate:()=>new Date(2026,1,day)}});
  const offer={number:"P-10",client:"Aspen",items:[{name:"Hosting"},{name:"Skipped"}]};
  const first={id:"old",clientId:"one",active:false,state:"converted",snapshot:JSON.stringify(offer),choices:"AD",
    contract:{title:"Agreement"},clientSignature:mark(1),clientContractSignature:mark(1),studioContractSignature:mark(2)};
  const latest={...first,id:"new",active:true,clientId:"two",studioContractSignature:mark(5),
    snapshot:JSON.stringify({...offer,client:"Spruce",number:"P-11"})};
  const data={clients:[{id:"one",name:"Renamed Studio",email:"hello@example.com"}],
    proposals:[first,{...first,id:"pending",state:"accepted"},latest]};
  const records=allSigned(data);
  assert.deepEqual(records.map(p=>p.id),["new","old"]);
  const html=signedArchive({escapeText:String,btn:label=>label},records);
  assert.match(html,/Spruce.*ViewDownload PDF.*Aspen.*Hosting/s);
  assert.doesNotMatch(html,/Skipped|pending/);
  const index=searchIndex("Contracts",{...data,proposals:records});
  for(const term of ["aspen","REnamed studio","hello@example.com","P-10","Hosting"]){
    assert(matchesQuery(term)(index.get("old")));
  }
  assert(!matchesQuery("Skipped")(index.get("old")));
  assert.deepEqual(signedFor(data,null,true),[]);
});

test("signed contract cards isolate clients and use the agreed proposal and both signatures",()=>{
  const signedAt={toDate:()=>new Date("2026-12-23T00:00:00Z")};
  const snapshot=JSON.stringify({client:"Taylor",currency:"USD",number:"P-4",discount:{type:"percent",value:10},
    items:[{name:"Setup",required:true,rate:100,qty:1},{name:"Hosting",billing:"monthly",rate:20,qty:1},{name:"Skipped",rate:400,qty:1}]});
  const record={id:"signed",clientId:"one",active:true,state:"converted",snapshot,choices:"AD",
    contract:{title:"Support agreement",body:"1. Scope\nOriginal terms"},clientSignature:{signedAt,name:"Taylor"},
    clientContractSignature:{signedAt,image:"data:image/png;base64,iVBORw0KGgoAAA=="},studioContractSignature:{signedAt,name:"Team"}};
  const data={clients:[{name:"Taylor",id:"one"}],invoices:[],sites:[],proposals:[
    record,{...record,id:"other",clientId:"two"},{...record,id:"revoked",active:false},
    {...record,id:"missing",studioContractSignature:null},{...record,id:"pending",state:"accepted"},
    {...record,id:"unconfirmed",studioContractSignature:{signedAt:null}},{...record,id:"old",contract:null}
  ]};
  assert.deepEqual(signedFor(data,"one",true).map(p=>p.id),["signed"]);
  assert.deepEqual(signedFor(data,"one",false).map(p=>p.id),["signed","revoked"]);
  const ctx={data,price:n=>"$"+n/100,escapeText:v=>String(v??""),btn:label=>label};
  assert.match(signedCards(ctx,"one"),/contract-tile.*Fully signed.*Support agreement.*View.*Download PDF/s);
  const archive=portalPage(ctx,"Signed Documents");
  assert.match(archive,/data-record="signed"/);
  assert.doesNotMatch(archive,/data-record="(other|revoked|missing|pending|old)"/);
  const file=contractDocument(record,ctx.price);
    assert.equal(file.creator,null);
    for(const mark of [{name:"Alex Sample"},{image:"data:image/png;base64,iVBORw0KGgoAAA=="}]){
      const signed={...record,creatorUid:"creator",creatorSignature:{...mark,uid:"creator",signedAt,signer:"Alex"}};
      const pdf=contractDocument(signed,ctx.price);
      assert.equal(pdf.creator.label,"siteYeti Proposal Signature · Alex");
      assert.equal(pdf.creator.name||pdf.creator.image,mark.name||mark.image);
      assert.deepEqual(pdf.approval,file.approval);
      assert.deepEqual(pdf.signatures,file.signatures);
      assert.equal(pdf.creator.uid,undefined);
      for(const mode of [{review:true},{signedCopy:true},{}]){
        const html=proposalPage({...ctx,...mode},signed);
        assert.match(html,/siteYeti Proposal Signature · Alex.*Client Signature.*Client Contract Signature.*VGDev LLC Signature/s);
        assert(html.includes(mark.name||mark.image));
      }
    }
  assert.deepEqual(file.items.map(item=>item.name),["Setup","Hosting"]);
  assert.deepEqual(file.decisions.map(item=>[item.name,item.approved]),[["Setup",true],["Hosting",true],["Skipped",false]]);
  const packet=proposalPage({...ctx,signedCopy:true},record);
  assert.match(packet,/Setup.*Approved.*Skipped.*Declined.*Client Signature.*Original terms.*Client Contract Signature.*VGDev LLC Signature/s);
  assert.doesNotMatch(packet,/sheet-tools|Revoke Link|Reuse|View Invoice|Update Contract|Delete/);
  assert.match(proposalList(ctx,[record],true),/offer-banner.*Proposal.*siteyeti.svg.*Taylor.*2 items.*Contract · Support agreement.*Setup.*OpenReuseDelete/s);
  assert.deepEqual(file.totals.slice(-2),[["First Bill","$108",true],["Monthly thereafter","$20"]]);
  assert.equal(file.paragraphs[0].body,"Original terms");
  assert.equal(file.originalTotal,"$120");
  assert.equal(file.signatures[0].image,record.clientContractSignature.image);
  assert.equal(file.signatures[1].name,"Team");
  for(const review of [true,false]){
    const page=proposalPage({...ctx,review},record);
    assert.match(page,/Client Signature.*agreement proposal-sheet.*Contract.*Original terms.*Client Contract Signature.*VGDev LLC Signature/s);
    assert.equal(page.match(/agreement proposal-sheet/g).length,1);
  }
});

test("only unsigned drafts or shared proposals can refresh from their own template",()=>{
  const source={id:"support",title:"Support",body:"Updated terms"};
  const data={contractTemplates:[source]};
  const sent={state:"sent",contract:{...terms(source),body:"Original"}};
  assert.deepEqual(latestContract(sent,data),terms(source));
  assert.deepEqual(latestContract({...sent,state:"draft"},data),terms(source));
  assert.equal(latestContract({state:"sent"},data).templateId,"default");
  assert.equal(latestContract(sent,{}),null);
  assert.equal(latestContract({...sent,contract:terms(source)},data),null);
  for(const state of ["accepted","declined","converted"])assert.equal(latestContract({...sent,state},data),null);
  for(const key of ["clientSignature","clientContractSignature","studioContractSignature"])
    assert.equal(latestContract({...sent,[key]:{}},data),null);
  assert.equal(sent.contract.body,"Original");
});

test("the default agreement uses a single client notice period and separates invoice deadlines",()=>{
  const {body}=terms(templates({})[0]);
  assert.match(body,/at least 30 calendar days’ written notice under Section 9/);
  assert.match(body,/30 calendar days after VGDev LLC receives the notice/);
  assert.match(body,/full fee for the billing cycle in progress when notice is received, less any amount already paid/);
  assert.match(body,/each additional cycle that starts in the 30 calendar days immediately before cancellation takes effect, VGDev LLC may require the full renewal fee without proration/);
  assert.match(body,/cycles starting before that final window are billed as usual/);
  assert.match(body,/Invoices are payable by the due date shown on each invoice unless the approved proposal specifies a different deadline/);
  assert.doesNotMatch(body,/\b(?:10|14|ten|fourteen)[ -](?:calendar |business )?days?\b/i);
  const preview=templateSheet(String,templates({})[0]);
  const sections=[...preview.matchAll(/<h3>(\d+)\. /g)].map(m=>Number(m[1]));
  assert.deepEqual(sections,[1,2,3,4,5,6,7,8,9,10]);
  assert.match(preview,/4\. Client Cancellation.*5\. Suspension and Termination.*9\. Notices and Disputes/s);
});

test("default terms distinguish overdue suspension from termination and preserve signed copies",()=>{
  const standard=terms(templates({})[0]);
  assert.match(standard.body,/undisputed amount remains unpaid after its due date, VGDev LLC may immediately suspend or terminate any or all services by written notice/);
  assert.match(standard.body,/During suspension for nonpayment, VGDev LLC may continue to bill monthly and other recurring fees/);
  assert.match(standard.body,/no renewal fee is due for a cycle beginning on or after its effective end date, even if invoiced in advance/);
  assert.match(standard.body,/client remains responsible for fees already incurred/);
  assert.match(standard.body,/Autopay is optional and requires separate authorization.*does not authorize automatic withdrawals/);
  const previous={state:"sent",contract:{...standard,body:"Previous agreement"}};
  assert.deepEqual(latestContract(previous,{}),standard);
  assert.equal(latestContract({...previous,clientSignature:{}},{}),null);
  assert.equal(previous.contract.body,"Previous agreement");
});

test("contracts default to VGDev LLC and saved copies remain independent of the library",()=>{
  const starter=templates({})[0];
  assert.equal(starter.id,"default");
  assert.match(starter.body,/VGDev LLC.*Termination.*Liability Limits.*Notices and Disputes/s);
  assert.match(starter.body,/All payments to VGDev LLC are final and non-refundable.*Exceptions apply only when expressly stated.*approved proposal.*when required by law/);
  assert.match(starter.body,/This policy applies regardless of which party ends the engagement/);
  assert.doesNotMatch(starter.body,/will refund unused advances/);
  const custom={id:"default",title:"Support",body:"Initial terms",revision:1};
  const saved=terms(templates({contractTemplates:[custom]})[0]);
  custom.body="New terms";
  assert.deepEqual(saved,{templateId:"default",title:"Support",body:"Initial terms"});
  assert.throws(()=>terms({...custom,body:"  "}));
  assert.throws(()=>terms({...custom,body:"a".repeat(30001)}));
});

function assertDrawFirst(html){
  assert.match(html,/id="proposal-draw" aria-pressed="true"/);
  assert.match(html,/id="proposal-type" aria-pressed="false"/);
  assert.match(html,/<canvas id="proposal-ink"[^>]*>/);
  assert.doesNotMatch(html,/<canvas id="proposal-ink"[^>]*hidden/);
  assert.match(html,/<input id="proposal-name"[^>]*hidden/);
}

test("contract reuse is limited to a drawing from the same proposal and client account",()=>{
  const snapshot=JSON.stringify({number:"P1",client:"Client",currency:"USD",items:[{name:"Site",qty:1,rate:50,required:true}]});
  const p={state:"accepted",active:true,contract:terms(templates({})[0]),snapshot,choices:"",optional:0,count:1};
  const ctx={uid:"client",review:"proposal-id",escapeText:String,price:String,btn:String,data:{}};
  const image="data:image/png;base64,iVBORw0KGgoAAA==";
  const view=clientSignature=>proposalPage(ctx,{...p,clientSignature});
  assert.match(view({uid:"client",image}),/Use my proposal signature.*previous-mark.*proposal-consent.*Sign Contract/s);
  for(const mark of [{uid:"other",image},{image},{uid:"client",name:"Client"}]){
    assert.doesNotMatch(view(mark),/reuse-mark|previous-mark/);
  }
});

test("contract signatures follow proposal approval and replace duplicate invoice signing",()=>{
  const snapshot=JSON.stringify({number:"PRO-4",client:"Client",currency:"USD",items:[{name:"Design",qty:1,rate:100,required:true}]});
  const p={id:"p",state:"sent",active:true,contract:terms(templates({})[0]),choices:"",snapshot,optional:0,count:1};
  const ctx={escapeText:String,price:String,btn:name=>name,arrowOut:"",data:{clients:[],sites:[],invoices:[],proposals:[p]}};
  const client=()=>proposalPage({...ctx,review:true},p);
  assert.match(client(),/Sign and Approve.*agreement proposal-sheet.*Web Services Agreement/s);
  assert.doesNotMatch(client(),/class="contract-sign"/);
  Object.assign(p,{state:"accepted",clientSignature:{name:"Client"}});
  assert.equal(needsContract(p),true);
  assert.equal(needsStudio(p),false);
  assert.match(portalPage(ctx,"Proposals"),/Ready for Review.*Sign Contract/s);
  assert.match(client(),/Client Signature.*Client Contract Signature.*Sign Contract/s);
  assertDrawFirst(client());
  assert.doesNotMatch(proposalPage(ctx,p),/Countersign Contract|Create Invoice/);
  p.clientContractSignature={name:"Client"};
  assert.equal(needsStudio(p),true);
  assert.equal(needsContract(p),false);
  assert.match(proposalPage(ctx,p),/Countersign Contract/);
  assert.doesNotMatch(client(),/Countersign Contract|class="contract-sign"/);
  Object.assign(p,{state:"converted",studioContractSignature:{name:"Team"}});
  assert.match(client(),/Fully signed.*Client Contract Signature.*VGDev LLC Signature.*Team/s);
  for(const portal of [true,false]){
    const bill={contractId:p.id,state:"open"};
    assert.equal(invoiceProgress(bill,portal).canSign,false);
    assert.equal(invoiceProgress(bill,portal).ready,true);
    assert.equal(invoiceProgress({...bill,state:"paid"},portal).ready,false);
  }
});

test("client avatars use a local thumbnail or fall back to escaped initials",()=>{
  const h=value=>value.replaceAll("<","&lt;");
  const client={name:"Aspen Design",photo:"data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2Q=="};
  assert.match(clientAvatar(client,h),/<img src="data:image\/jpeg;base64,/);
  for(const photo of [undefined,"","https://example.org/avatar.png","data:image/svg+xml;base64,PHN2Zy8+",client.photo+'" onerror="x']){
    assert.match(clientAvatar({...client,photo},h),/>AD<\/span>/);
  }
  assert.match(clientAvatar({name:"<Studio Works"},h),/>&lt;W<\/span>/);
});
import {paidLineAmounts,paidItems} from "./invoice-work.js";

test("paid invoice lines reconcile to the discounted payment across both profile tabs",()=>{
  const invoice={number:"INV-8",currency:"USD",tax:10,discount:{type:"fixed",value:5},items:[
    {name:"Hosting",description:"Backups",qty:"2",rate:"50",billing:"monthly",discount:{type:"percent",value:20}},
    {name:"Brand",qty:"1.25",rate:"20",billing:"once",discount:{type:"fixed",value:5}},
    {name:"Bonus",qty:1,rate:99,free:true},
    {name:"",qty:1,rate:""}
  ]};
  const rows=paidItems("abc",invoice,"2026-07-02").filter(Boolean);
  assert.deepEqual(rows.map(x=>x.paidCents),[8360,2090,0]);
  assert.equal(rows[0].units,2000);
  assert.equal(rows[1].units,1250);
  assert.equal(rows[0].details,"Backups");
  assert.equal(rows[2].billing,"once");
  assert.equal(rows[0].invoiceId,"abc");
  assert.equal(rows[0].started,"2026-07-02");
  const total=tab=>profileItems(rows,tab).totals[0].cents;
  assert.equal(total("services"),8360);
  assert.equal(total("purchases"),2090);
  rows[1].fulfilled=true;
  assert.equal(total("services")+total("purchases"),amounts(invoice).total);
});

test("shared discounts handle spare cents, fully discounted lines and zero invoices",()=>{
  const items=["once","quarterly","annual"].map(billing=>({billing,rate:1,qty:1,name:"Sample"}));
  assert.deepEqual(paidLineAmounts({items,discount:{type:"fixed",value:0.01}}),[100,100,99]);
  assert.deepEqual(paidLineAmounts({items,discount:{type:"percent",value:100}}),[0,0,0]);
  assert.deepEqual(paidLineAmounts({items:items.map(x=>({...x,free:true}))}),[0,0,0]);
  const rows=paidItems("test",{number:"1",items,currency:"USD",discount:{type:"percent",value:100}},"2026-03-01");
  assert.equal(profileItems(rows,"purchases").totals[0].cents,0);
  assert.deepEqual(profileItems(rows,"services").totals.map(x=>x.cents),[0,0]);
});

test("client services snapshot product terms and total active charges by currency and period",()=>{
  const product={id:"hosting",name:"Hosting",description:"Managed",units:1500,cents:1299,free:false,currency:"USD",billing:"monthly"};
  const service=serviceFromProduct(product,"2026-07-01");
  product.cents=5000;
  assert.equal(service.rate,1299);
  assert.equal(service.details,"Managed");
  assert.equal(service.status,"active");
  assert.equal(service.productId,"hosting");
  const free=serviceFromProduct({...product,free:true,cents:0,originalCents:1200},"2026-07-01");
  assert.equal(free.rate,1200);
  assert.deepEqual(profileItems([service,free,{...service,status:"paused"},{...service,status:"ended"},
    {...service,currency:"EUR"},{...service,billing:"annual"},{...service,productId:"",units:1000}],"services").totals,[
    {currency:"EUR",billing:"monthly",cents:1949},
    {currency:"USD",billing:"monthly",cents:5197},
    {currency:"USD",billing:"annual",cents:1949}
  ]);
});

test("client tabs separate one-time purchases, including existing free and archived records",()=>{
  const purchase={kind:"service",id:"old",billing:"once",rate:1200,units:2000,currency:"USD",started:"2026-01-01",status:"active"};
  const recurring={...purchase,id:"service",billing:"quarterly"};
  const free={...purchase,id:"free",free:true,started:"2026-02-01"};
  const archived={...purchase,id:"archived",status:"ended"};
  const items=[purchase,recurring,free,archived];
  assert.deepEqual(profileItems(items,"services"),{active:[recurring],past:[],totals:[{currency:"USD",billing:"quarterly",cents:2400}]});
  assert.deepEqual(profileItems(items,"purchases"),{active:[free,purchase],past:[archived],totals:[{currency:"USD",billing:"once",cents:2400}]});
});

test("unread badges count incoming messages for each account independently",()=>{
  const messages=[
    {staff:false,by:"client",updated:5},
    {staff:true,by:"sam",updated:4},
    {staff:true,by:"kim",updated:3},
    {staff:false,by:"client",updated:2}
  ];
  assert.equal(unreadCount(messages,null,"sam",false),1);
  assert.equal(unreadCount(messages,null,"alex",false),2);
  assert.equal(unreadCount(messages,2,"alex",false),1);
  assert.equal(unreadCount(messages,2,"client",true),2);
  assert.equal(unreadCount(messages,4,"client",true),0);
  assert.equal(unreadCount(messages,5,"sam",false),0);
});

test("list searches combine owner, site, contact and document terms without mixing clients",()=>{
  const clientId="a";
  const invoice={client:"Former Name",number:"INV-973",currency:"USD",items:[
    {name:"Website",required:true},{name:"Hosting",description:"Daily backups"}]};
  const data={
    clients:[{id:"a",name:"Café North",contact:"Sam Green",email:"sam@example.test",username:"sgreen"},{id:"b",name:"South"}],
    sites:[{id:"one",clientId,label:"Shop",url:"https://shop.test"},{id:"two",clientId:"b",label:"Portfolio"}],
    rooms:[{id:"chat",clientId}],
    invoices:[{id:"bill",clientId,invoice,state:"open"}],
    proposals:[{id:"p",clientId,snapshot:JSON.stringify(invoice),state:"converted",choices:"D",clientSignature:{}}],
    bills:[{name:"Support",client:clientId}]
  };
  const find=(section,q,portal=false)=>[...searchIndex(section,data,portal)].filter(([,text])=>matchesQuery(q)(text)).map(([id])=>id);
  assert.deepEqual(find("Sites","  CAFE   Shop.TEST "),["one"]);
  assert.deepEqual(find("Sites","south shop"),[]);
  assert.deepEqual(find("Clients","@sgreen shop"),["a"]);
  assert.deepEqual(find("Messages","sam@ green"),["chat"]);
  assert.deepEqual(find("Invoices","973 Former north unpaid"),["bill"]);
  assert.deepEqual(find("Invoices","paid"),[]);
  assert.deepEqual(find("Proposals","signed cafe backups"),["p"]);
  assert.deepEqual(find("Proposals","backups",true),[]);
  assert.deepEqual(find("Billing","north support"),["0"]);
});
import {following,advance,scheduleDefaults,noticeFor,recurringStats,due,scheduledBill,scheduledInMonth} from "./functions/billing-core.js";
test("monthly due includes every weekly bill with the discount applied just once",()=>{
  const p={...scheduleDefaults("client","2027-01-01"),cycle:"weekly",tax:100,cents:1000,discount:500};
  assert.equal(scheduledInMonth(p,"2027-01-01"),5000);
  assert.equal(scheduledInMonth({...p,end:"2027-01-08"},"2027-01-01"),1700);
  assert.equal(scheduledInMonth({...p,state:"paused"},"2027-01-01"),0);
});
test("reversing a payment removes its fee and unpaid balances exclude unsigned and processing invoices",()=>{
  const open={state:"open",invoice:{currency:"USD",due:"2027-01-01"},amount:500};
  const fee={target:"one",currency:"USD",fee:25,updated:{toMillis:()=>1000,toDate:()=>new Date(2027,0,2)}};
  const report=revenueReport({invoices:[open,{...open,planId:"p",settlement:{status:"processing"}}],clients:[],expenses:[],
    billingLog:[{target:"one",action:"open",updated:{toMillis:()=>2000}},fee]},"USD","2027-01-16","all");
  assert.equal(report.fees,0);
  assert.equal(report.invoices.outstanding,0);
});
import {renewalPlans,syncInvoiceItems} from "./invoice-work.js";
import {settlementChanges} from "./billing-store.js";
test("cash covers the first period and creates only the next recurring bills",async t=>{
  const {initializeApp,deleteApp}=await import("firebase/app");
  const {getFirestore}=await import("firebase/firestore");
  const app=initializeApp({projectId:"demo-siteyeti"},"cash-test");
  t.after(()=>deleteApp(app));
  const ctx={db:getFirestore(app),id:"first",uid:"staff",start:"2028-01-31"};
  const invoice={number:"TEST",currency:"USD",items:[
    {name:"Hosting",billing:"monthly",rate:20,qty:1},
    {name:"Maintenance",billing:"quarterly",rate:90,qty:1},
    {name:"Domain",billing:"annual",rate:35,qty:1},
    {name:"Setup",billing:"once",rate:50,qty:1},
    {name:"Included",billing:"monthly",rate:10,qty:1,free:true}]};
  const row={state:"open",clientId:"client",contractId:"first",snapshot:JSON.stringify(invoice)};
  const writes=new Map([["clients/client",{}]]);
  const tx={get:async ref=>({exists:()=>writes.has(ref.path),data:()=>writes.get(ref.path)}),
    set:(ref,value)=>writes.set(ref.path,value)};
  const payment=settlementChanges(row,"paid","Cash");
  assert.equal(payment.settlement.method,"Cash");
  assert.equal(payment.state,"paid");
  await assert.rejects(syncInvoiceItems(tx,ctx,{...row,clientId:"missing"},payment),/Link this invoice/);
  await syncInvoiceItems(tx,ctx,row,payment);
  const plans=()=>[...writes].filter(([path])=>path.startsWith("billPlans/")).map(([,p])=>p);
  assert.deepEqual(plans().map(p=>[p.next,p.cents,p.source]),[
    ["2028-02-29",2000,"first"],["2028-04-30",9000,"first"],["2029-01-31",3500,"first"]]);
  assert.equal(writes.get("clients/client/work/invoice_first_3").paidCents,5000);
  assert.equal(writes.size,9);
  await assert.rejects(syncInvoiceItems(tx,ctx,row,payment),/schedule already exists/);
  const p={...plans()[0],id:"invoice_first_0"};
  const bill=scheduledBill(p,{name:"Test"},p.next);
  await syncInvoiceItems(tx,{...ctx,id:"renewal"},bill,settlementChanges(bill,"paid","Cash"));
  assert.equal(writes.size,9);
});

test("billing anchors survive short months, custom cycles, skips and end dates",()=>{
  const p=scheduleDefaults("client","2028-01-31");
  assert.equal(following(p),"2028-02-29");
  assert.equal(following({...p,...advance(p)}),"2028-03-31");
  assert.equal(following({...p,cycle:"weekly",step:2}),"2028-02-14");
  assert.equal(following({...p,cycle:"annual"}),"2029-01-31");
  assert.equal(following({...p,cycle:"quarterly"}),"2028-04-30");
  assert.equal(following({...p,cycle:"semiannual"}),"2028-07-31");
  assert.equal(following({...p,cycle:"once"}),"");
  assert.equal(advance({...p,end:p.next},true).state,"ended");
  assert(!due(p,"2028-01-23")&&due(p,"2028-01-24"));
  assert(!due({...p,state:"paused"},"2028-02-05"));
});
test("prepaid periods, item discounts, tax, first bill discounts and recurring forecasts",()=>{
  const invoice={currency:"USD",discount:{type:"percent",value:50},tax:10,items:[
    {name:"Hosting",billing:"monthly",qty:1,rate:100,discount:{type:"percent",value:50}},
    {name:"Care",billing:"monthly",qty:1,rate:100},{name:"Domain",billing:"annual",qty:1,rate:25},
    {name:"Free",billing:"monthly",qty:1,rate:10,free:true},{name:"Website",billing:"once",qty:1,rate:1500}]};
  const plans=renewalPlans("i",invoice,"c","2027-01-15").map(x=>x.plan);
  assert.deepEqual(plans.map(p=>[p.next,p.cents,p.tax]),[["2027-02-15",5000,500],["2027-02-15",10000,1000],["2028-01-15",2500,250]]);
  assert.deepEqual(recurringStats(plans,"USD","2027-01-16"),{monthly:15208,annual:182500,forecast:182500,lost:0});
});
test("pending, settled and waived invoices suppress reminders and duplicate collection",()=>{
  const p={...scheduleDefaults("client","2027-01-20"),name:"Hosting",currency:"USD",cents:4900,id:"p"};
  const r=scheduledBill(p,{name:"Client"},"2027-01-13");
  assert.match(noticeFor(r,p,"2027-01-17").title,/Upcoming/);
  for(const status of ["void","processing","paid"])assert.equal(noticeFor({...r,settlement:{status}},p,p.next),undefined);
  assert.throws(()=>settlementChanges({...r,state:"paid"},"paid","Cash"));
  assert.throws(()=>settlementChanges({...r,planId:null},"paid","Cash"));
});
test("refunds offset original pre-tax receipts and one fee is counted once",()=>{
  const stamp={toDate:()=>new Date(2027,0,8),toMillis:()=>1000};
  const r={state:"paid",amount:1100,taxCents:100,paidAt:stamp,invoice:{currency:"USD"},settlement:{status:"refunded",changed:stamp}};
  const report=revenueReport({invoices:[r],clients:[],expenses:[],billingLog:[{currency:"USD",fee:40,updated:stamp}]},"USD","2027-01-16","all");
  assert.deepEqual([report.net,report.refunds,report.taxCollected,report.fees],[-40,1100,0,40]);
});
import {proposalBadges,proposalPage,proposalList,needsSignature,convertAccepted,proposalShareIssue} from "./proposals.js";

test("sharing accepts an explicit zero with a full item discount and identifies incomplete rows",()=>{
  const line={name:"Hosting",rate:"30",qty:"1"};
  const discount={type:"percent",value:100};
  const offer={client:"Sample",items:[line,{...line,name:"Setup",rate:"0.00",discount},{...line,discount}]};
  const issue=changes=>proposalShareIssue({...offer,items:[line,{...offer.items[1],...changes}]});
  assert.equal(proposalShareIssue(offer),"");
  assert.equal(issue({rate:0}),"");
  assert.equal(issue({rate:"",free:true}),"");
  assert.equal(amounts(offer).total,3000);
  for(const rate of [""," ","-1",null,undefined,"bad"])assert.match(issue({rate}),/Item 2.*Setup/);
  for(const other of [undefined,{type:"percent",value:99},{type:"fixed",value:100}]){
    assert.match(issue({discount:other}),/Item 2.*Setup/);
  }
  assert.match(proposalShareIssue({...offer,discount,items:[{...line,rate:0}]}),/Item 1/);
  assert.match(issue({name:" "}),/Item 2 needs a name/);
  assert.match(proposalShareIssue({...offer,client:" "}),/client name/);
});

test("proposal signatures gate approval and legacy conversion, with separate badges and print evidence",()=>{
  const snapshot=JSON.stringify({number:"P1",client:"Aspen",currency:"USD",items:[{name:"Design",qty:1,rate:100,required:true}]});
  const legacy={state:"accepted",choices:"",snapshot,optional:0,count:1,active:true};
  const signed={...legacy,clientSignature:{name:"Taylor & Co",signedAt:{toDate:()=>new Date(2026,11,1)}}};
  const ctx={escapeText:v=>String(v??"").replaceAll("&","&amp;"),price:String,btn:()=>"",data:{clients:[],invoices:[],proposals:[legacy]}};
  for(const state of ["sent","accepted","converted"]){
    const p={...legacy,state};
    assert.equal(needsSignature(p),true);
    assert.match(proposalBadges(p),/Awaiting signature/);
    assert.match(proposalPage({...ctx,review:true},p),/proposal-name.*proposal-consent.*Sign and Approve/s);
    assertDrawFirst(proposalPage({...ctx,review:true},p));
    assert.match(proposalPage({...ctx,review:true},p),/proposal-clear/);
  }
  for(const state of ["draft","declined"])assert.doesNotMatch(proposalBadges({state}),/signature|Signed/);
  assert.doesNotMatch(proposalPage(ctx,legacy),/Create Invoice/);
  convertAccepted(ctx);
  assert.match(proposalPage(ctx,signed),/Approved.*Signed.*Client Signature.*Taylor &amp; Co/s);
  const drawn={...signed,clientSignature:{image:"data:image/png;base64,iVBORw0KGgoAAA==",signedAt:signed.clientSignature.signedAt}};
  for(const review of [true,false]){
    const page=proposalPage({...ctx,review},drawn);
    assert.match(page,/Client Signature.*<img src="data:image\/png;base64,.*Drawn client signature/s);
    assert.doesNotMatch(page,/proposal-ink|proposal-name|proposal-consent/);
  }
  assert.doesNotMatch(proposalPage({...ctx,review:true},signed),/proposal-name|Awaiting signature/);
  assert.match(proposalBadges({...signed,state:"converted"}),/Invoiced.*Signed/);
});

test("overview keeps older pins, deduplicates recent notes and shows three at most",()=>{
  const notes=[1,2,3,4,5].map(n=>({id:String(n),pinned:n===1||n===4,updated:{toMillis:()=>n}}));
  const pins=notes.filter(n=>n.pinned);
  assert.deepEqual(planningPreview(pins,notes.slice(-3)).map(n=>n.id),["4","1","5"]);
  assert.deepEqual(planningPreview([],notes.slice(-2)),[notes[3],notes[4]]);
  assert.deepEqual(planningPreview([],[]),[]);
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
  assert.deepEqual(month.clients.map(c=>[c.name,c.net]),[["Aspen",-2000],["VGDev LLC",-500]]);
  assert.deepEqual(month.categories,[["Domain",12500]]);
  assert.deepEqual(report("3").months.map(m=>m.net),[0,0,-2500]);
  assert.equal(report("year").net,7500);
  assert.equal(report("all").net,17500);
  assert.equal(report("all").months.length,12);
  assert.equal(revenueReport(data,"USD","2027-01-01","3").months[1].key,"2026-12");
  assert.equal(revenueReport(data,"USD","2027-01-01","year").net,0);
});

test("profile totals follow Revenue across dates, fees, adjustments, currencies and reassignment",()=>{
  const at=date=>({toDate:()=>new Date(date+"T12:00:00"),toMillis:()=>new Date(date+"T12:00:00").getTime()});
  const stamp=at("2026-12-02");
  const bill={state:"paid",clientId:"a",invoice:{currency:"USD"},paidAt:at("2024-10-01"),taxCents:1000,amount:11000,
    stripeAdjustments:[{kind:"refund",amount:2200,at:stamp.toMillis()/1000}]};
  const cost={date:"2026-12-10",category:"Hosting",currency:"USD",clientId:"a",paid:true,cents:1500};
  const fee={action:"paid",clientId:"a",target:"invoice",currency:"USD",fee:100,updated:stamp};
  const data={clients:[{id:"a",name:"Studio"},{id:"b",name:"Studio"}],
    expenses:[cost,{...cost,paid:false},{...cost,clientId:""},{...cost,clientId:"b"},{...cost,currency:"CAD"}],
    invoices:[bill,{...bill,clientId:"b"},{...bill,state:"open"},{...bill,invoice:{currency:"CAD"}}],
    billingLog:[fee,fee,{...fee,target:"other",clientId:"b"},{...fee,target:"corrected"},{...fee,target:"corrected",action:"open",fee:0}]};
  const today=()=>"2026-12-21";
  for(const range of ["month","3","6","12","year","all"]){
    const r=revenueReport(data,"USD",today(),range,"a");
    const total=revenueReport(data,"USD",today(),range).clients.find(x=>x.id==="a");
    assert.deepEqual([r.revenue,r.cost,r.net],[total.revenue,total.cost,total.net]);
    assert.equal(r.collected-r.refunds-r.reversals,range==="all"?8800:-2200);
    assert.equal(r.net,range==="all"?6400:-3600);
    assert.equal(r.fees,100);
  }
  const ctx={data,today,price:String,money:"USD",clientRange:"all",currency:"",btn:()=>""};
  assert.match(clientFinances(ctx,"a"),/Lifetime.*Paid by Client.*8800.*Client Costs.*1600.*Net Profit.*6400/);
  assert.match(clientFinances({...ctx,expenseError:true},"a"),/8800.*Expenses unavailable.*Net Result.*—/);
  cost.clientId="";
  assert.equal(revenueReport(data,"USD",today(),"all","a").cost,100);
  assert.equal(revenueReport(data,"USD",today(),"all").cost,4700);
});

test("overview and merged analytics use the same net and keep invoice status independent of period",()=>{
  const paid=(month,amount)=>({state:"paid",invoice:{currency:"USD",items:[{qty:1,rate:amount/100}]},amount,
    paidAt:{toDate:()=>new Date(2026,month,5),toMillis:()=>month}});
  const open={state:"open",contractId:"signed",invoice:{currency:"USD",due:"2026-12-01"},amount:10000};
  const data={clients:[],invoices:[paid(0,4000),paid(11,6000),open,{...open,state:"draft"},
    {...open,invoice:{currency:"EUR",due:"2026-12-01"}}],
    expenses:[{paid:true,date:"2026-12-10",category:"Hosting",currency:"USD",cents:15000}]};
  const report=period=>revenueReport(data,"USD","2026-12-21",period);
  const ctx={price:n=>String(n/100),escapeText:String,metric:(label,value)=>label+" "+value,btn:()=>"",when:()=>""};
  assert.match(overviewMetrics(ctx,report("all")),/negative.*-50.*Revenue 100.*Expenses 150.*Outstanding 100/);
  assert.doesNotMatch(overviewMetrics({...ctx,expenseError:true},report("all")),/negative|positive/);
  const month=report("month");
  assert.equal(month.net,-9000);
  assert.deepEqual(month.invoices,{paid:10000,open:1,outstanding:10000,overdue:1,pastDue:10000,drafts:1});
  const html=revenuePage(ctx,month,{range:"month",chart:"compare"});
  assert.match(html,/Billing Analytics.*Average Payment<strong>60.*Tax Collected<strong>0.*Paid Share of Billed Amount<strong>50%.*Drafts<strong>1/s);
  data.invoices=[];
  assert.match(overviewMetrics(ctx,report("all")),/negative.*-150/);
});

test("calendar tiles highlight urgent active deadlines and keep priority on upcoming entries",()=>{
  const date="2028-08-12";
  const projects=["Low","Normal","High",undefined].map((priority,i)=>({date,priority,title:"Project "+i}));
  const entries=calendarEntries({clients:[],invoices:[]},projects,[{date,title:"Call",priority:"High"}],String);
  assert.equal(entries[0].priority,null);
  assert.deepEqual(upcomingEntries(entries,date,"12:00").map(e=>e.priority),[null,"Low","Normal","High","Normal"]);
  assert.equal(frontEvent(entries).priority,"High");
  entries[3].completed=true;
  assert.equal(frontEvent(entries).priority,"Normal");
  assert.equal(frontEvent([entries[0]]),entries[0]);
  assert.equal(frontEvent([]),undefined);
});

test("dragging keeps the original revision and ignores billing items, invalid dates and no-op drops",()=>{
  const date="2028-01-31",next="2028-02-29";
  const item={id:"a",date,title:"Launch",revision:4};
  const entries=calendarEntries({clients:[],invoices:[]},[item],[{...item,time:"11:00",revision:8}],String);
  assert.deepEqual(entries.map(e=>[e.kind,e.revision]),[["deadline",4],["event",8]]);
  const ctx={get db(){assert.fail("Unexpected database access");}};
  for(const entry of entries){
    assert.equal(reschedule(ctx,entry,date),undefined);
    assert.equal(reschedule(ctx,entry,"2028-02-30"),undefined);
  }
  for(const kind of ["payment","due","unknown"])assert.equal(reschedule(ctx,{...item,kind},next),undefined);
});

test("calendar navigation preserves the selected day and clamps short months",()=>{
  assert.equal(shiftCalendarMonth("2028-01-31",1),"2028-02-29");
  assert.equal(shiftCalendarMonth("2027-03-31",-1),"2027-02-28");
  assert.equal(shiftCalendarMonth("2027-12-19",1),"2028-01-19");
});

test("upcoming list includes all-day tasks, future times and invoices across months",()=>{
  const date="2028-02-29";
  const entries=calendarEntries({clients:[],invoices:[
    {id:"paid",state:"paid",paidAt:{toDate:()=>new Date(2028,1,29)},invoice:{client:"A"}},
    {id:"due",state:"open",invoice:{due:"2028-03-02",client:"B"}}
  ]},[{id:"closed",title:"Closed",date,status:"Completed"},{id:"job",title:"Due",date}],
  [{id:"past",date:"2028-02-28"},{id:"early",date,time:"08:05"},{id:"call",date,time:"10:15"}],String);
  assert.deepEqual(upcomingEntries(entries,date,"09:00").map(e=>e.id),["job","call","due"]);
  assert.equal(entries.length,7);
});

test("calendar derives one due or payment entry per invoice, plus projects and custom events",()=>{
  const invoice={clientId:"a",id:"inv",state:"open",amount:1450,invoice:{due:"2028-03-04",currency:"USD",number:"A-1"}};
  const data={clients:[{id:"a",name:"Acme"}],invoices:[invoice,{...invoice,state:"draft"},{...invoice,settlement:{status:"void"}}]};
  const project={id:"logo",title:"Logo delivery",date:"2028-02-29",status:"In Progress",clientId:"a"};
  const meeting={id:"call",title:"Review",time:"09:30",date:"2028-02-29"};
  const events=()=>calendarEntries(data,[project,{...project,date:""}],[meeting],String);
  assert.deepEqual(events().map(e=>e.kind),["deadline","event","due"]);
  invoice.state="paid";
  invoice.paidAt={toDate:()=>new Date(2028,1,29,23,50)};
  assert.equal(events().find(e=>e.kind==="payment").date,"2028-02-29");
  assert.equal(events().some(e=>e.kind==="due"),false);
  const days=monthGrid("2028-02-29");
  assert(days.includes("2028-02-29"));
  assert.equal(days.length%7,0);
  assert.equal(monthGrid("2026-01-01")[0],"2025-12-28");
});
test("file actions switch at the deadline and retain a pending request",()=>{
  assert.equal(transferState({expiresAt:100},99),"Available");
  assert.equal(transferState({expiresAt:100},100),"Expired");
  assert.equal(transferState({expiresAt:100,requested:true},120),"Requested");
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

test("removing one monthly entry corrects only that month and preserves the renewal estimate",()=>{
  const monthly={name:"Backups",currency:"USD",cents:2500,billing:"monthly",category:"Hosting",clientId:""};
  const rows=["2026-10-31","2026-11-30","2026-12-20","2027-01-31"].map((date,i)=>({...monthly,date,paid:i<3,id:i}));
  const remaining=rows.filter(x=>x.id!==1);
  const summary=expenseSummary(remaining,"2026-12-22");
  assert.equal(summary.annual,30000);
  assert.equal(summary.spent,5000);
  assert.deepEqual(summary.due,[rows[3]]);
  const report=revenueReport({invoices:[],clients:[],expenses:remaining},"USD","2026-12-22","3");
  assert.deepEqual(report.months.map(m=>m.net),[-2500,0,-2500]);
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
  assert.deepEqual(find("VGDev LLC"),find("","overhead"));
  const totals=expenseSummary(find(),"2026-12-21");
  assert.equal(totals.annual,34800);
  assert.equal(totals.dueNow,12900);
  assert.equal(totals.spent,13500);
  assert.equal(totals.thisMonth,1500);
  assert.equal(expenseSummary(find("","1"),"2026-12-21").annual,12000);
});

test("client warnings count only past-due payable balances per client and currency",()=>{
  const day="2026-12-21";
  const bill={state:"open",planId:"plan",clientId:"a",amount:1800,invoice:{currency:"USD",due:"2026-12-19"}};
  const other={...bill,clientId:"b"};
  const dueToday={...bill,invoice:{...bill.invoice,due:day}};
  const bank={...bill,settlement:{status:"processing"}};
  const failed={...bill,settlement:{status:"failed"}};
  const action={...bill,invoice:{currency:"CAD",due:"2026-12-17"},settlement:{status:"action"}};
  const list=[bill,failed,action,other,dueToday,bank,{...bill,planId:null},{...bill,clientId:null},{...bill,amount:0},
    {...bill,state:"paid"},{...bill,state:"draft"},{...bill,settlement:{status:"void"}},{...bill,settlement:{status:"disputed"}}];
  const balances=clientBalances(list,day);
  assert.equal(balances.size,2);
  assert.equal(balances.get("a").unpaid,4);
  assert.deepEqual(balances.get("a").late,[bill,failed,action]);
  assert.equal(balances.get("a").days,4);
  assert.deepEqual([...balances.get("a").totals],[["USD",3600],["CAD",1800]]);
  assert.deepEqual(balances.get("b").late,[other]);
  assert.equal(isOverdue(dueToday,day),false);
  assert.equal(isOverdue(dueToday,"2026-12-22"),true);
});

test("invoice previews keep drafts and payment controls private and show the correct total",()=>{
  const ctx={billingDay:"2026-12-21",price:n=>"$"+n/100,escapeText:v=>String(v).replaceAll("<","&lt;"),
    btn:(text,action)=>'<button data-action="'+action+'">'+text+'</button>'};
  const invoice={client:"Aspen",number:"INV-10",currency:"USD",due:"2026-12-20",tax:10,
    items:[{name:"<Design>",qty:1,rate:200,billing:"quarterly"},{name:"Training",qty:1,free:true},{name:"Setup",qty:1,rate:50}]};
  const rows=[{invoice,state:"open"},{invoice:{...invoice,number:"INV-11"},state:"paid",paidAt:{toDate:()=>new Date(2026,11,19)}},
    {invoice:{...invoice,number:"Private"},state:"draft"}];
  const admin=invoiceCards(ctx,rows,false);
  assert.match(admin,/Draft/);
  for(const action of ["issue","withdraw-invoice","reopen","delete"])assert.ok(admin.includes('data-action="'+action+'"'));
  assert.doesNotMatch(admin,/Mark Paid/);
  const signed={invoice,state:"open",clientSignature:{},studioSignature:{}};
  assert.match(invoiceCards(ctx,[signed],false),/Awaiting payment.*Mark Paid/s);
  assert.doesNotMatch(invoiceCards(ctx,[signed],true),/Mark Paid|Delete/);
  const online={...ctx,payments:{live:true,manual:true}};
  const payable={...signed,amount:27500};
  assert.match(invoiceCards(ctx,[payable],false),/data-action="pay-cash"/);
  assert.doesNotMatch(invoiceCards(ctx,[payable],true),/pay-cash/);
  for(const patch of [{clientSignature:null},{stripeLive:true},{stripeTest:true},{amount:0},
    {state:"paid"},{settlement:{status:"processing"}},{settlement:{status:"action"}}])
    assert.doesNotMatch(invoiceCards(ctx,[{...payable,...patch}],false),/pay-cash/);
  assert.match(invoiceCards(ctx,[{...payable,state:"paid",settlement:{status:"paid",method:"Cash"}}],true),/Paid in Cash/);
  assert.match(invoiceCards(online,[payable],true),/data-action="bill-review">Pay Now/);
  assert.match(invoiceCards(ctx,[payable],true),/>Payment Options</);
  assert.doesNotMatch(invoiceCards(online,[payable],false),/>Pay Now</);
  assert.match(invoiceCards(online,[{...payable,stripeLive:true,settlement:{status:"processing"}}],true),/>Check Payment</);
  assert.equal(invoiceProgress({...signed,clientSignature:null},true).canSign,true);
  assert.equal(invoiceProgress({...signed,clientSignature:null},false).canSign,false);
  const client=invoiceCards(ctx,rows,true);
  assert.equal(client.match(/<article/g).length,2);
  assert.match(client,/Unpaid.*Due Dec 20, 2026.*3 items.*&lt;Design>.*\$200\/quarter.*Free.*\$275/s);
  assert.doesNotMatch(client,/Overdue/);
  assert.match(invoiceCards(ctx,[payable],true),/Overdue · Dec 20, 2026/);
  assert.match(client,/Paid Dec 19, 2026/);
  assert.doesNotMatch(client,/Private|Draft|Delete|Mark Paid|Mark Unpaid|Issue|Edit|<Design>/);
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
  assert.deepEqual(clientSections(clientPortals(ctx.data)),["Overview","Sites","Analytics","Documents","Files","Billing","Messages","Settings"]);
  assert.equal(clientDestination("files"),"Files");
  assert.match(portalPage(ctx,"Files"),/file-library/);
  const offers=portalPage(ctx,"Proposals");
  assert.match(offers,/#proposal\/one" aria-label="Review proposal P-1/);
  assert.match(offers,/Past Proposals.*#proposal\/two" aria-label="View proposal P-1 · Declined/);
  assert.match(offers,/No invoice created/);
  const approved=offers.split('#proposal/three')[1];
  assert.match(offers,/Awaiting signature/);
  assert.match(approved,/Invoiced.*Signed/);
  assert.doesNotMatch(approved,/Hosting/);
  assert.match(approved,/Design.*Training.*Free.*Approved Total.*\$250/s);
  const overview=portalPage(ctx,"Overview");
  assert.match(overview,/offer-tile sent.*Hosting.*\$150\/quarter.*All Items.*\$400/s);
  assert.doesNotMatch(overview,/#proposal\/(two|three)/);
  const analytics=portalPage(ctx,"Analytics","b");
  assert.match(analytics,/two.example.*Online · 200/);
  assert.doesNotMatch(analytics,/HTTP 404/);
  assert.match(analytics,/Analytics Coming Soon/);
  assert.match(portalPage(ctx,"Messages"),/id="compose"/);
});

test("Site Portal appears only for clients with enabled sites and keeps their list in name order",()=>{
  const client={id:"a",active:true};
  const site={clientId:"a",kind:"Site",active:true,sitePortal:true,portalId:"scope",label:"Main"};
  const data={clients:[client],sites:[{...site,active:false},{...site,sitePortal:false},{...site,portalId:""},
    {...site,kind:"Tool"},{...site,clientId:"b"}]};
  assert.equal(clientSections(clientPortals(data)).includes("Site Portal"),false);
  data.sites.push(site,{...site,label:"Blog",portalId:"blog"});
  assert.deepEqual(clientPortals(data).map(s=>s.label),["Blog","Main"]);
  assert.equal(clientSections(clientPortals(data))[2],"Site Portal");
  client.active=false;
  assert.deepEqual(clientPortals(data),[]);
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
  assert.equal(bill.originalTotal,45100);
  assert.equal(bill.originalSubtotal,41000);
  assert.equal(bill.originalOnce,10000);
  assert.deepEqual(bill.cycles.map(c=>c.originalRenewal),[1100,11000,22000]);
  assert.equal(bill.once,10000);
  assert.deepEqual(bill.cycles.map(c=>[c.key,c.renewal]),[
    ["monthly",1100],["quarterly",9900],["annual",22000]
  ]);
  assert.deepEqual(amounts({items:[{qty:1,rate:10}]}).cycles,[]);
});

test("discount displays compare like-for-like prices after selections and tax",()=>{
  const invoice={number:"INV-1",client:"Sample",currency:"USD",tax:10,discount:{type:"fixed",value:5},items:[
    {name:"Hosting",qty:2,rate:50,required:true,billing:"monthly",discount:{type:"percent",value:20}},
    {name:"Training",qty:1,rate:250},{name:"Consultation",qty:1,rate:10,free:true,required:true}
  ]};
  const proposal={id:"example",state:"accepted",choices:"D",snapshot:JSON.stringify(invoice)};
  const ctx={price:n=>"$"+(n/100).toFixed(2),escapeText:s=>s||"",btn:()=>"",arrowOut:"",
    data:{clients:[],proposals:[proposal],invoices:[]}};
  const selectedTotal=/<del [^>]*>\$110\.00<\/del> <ins [^>]*>\$82\.50<\/ins>/;
  for(const review of [true,false]){
    const html=proposalPage({...ctx,review},proposal);
    assert.match(html,selectedTotal);
    assert.match(html,/<del [^>]*>\$100\.00<\/del> <ins [^>]*>\$80\.00<\/ins>/);
    assert.match(html,/<del [^>]*>\$110\.00<\/del> <ins [^>]*>\$88\.00<\/ins>/);
    assert.match(html,/<del [^>]*>\$10\.00<\/del> <ins [^>]*>Free<\/ins>/);
    assert.doesNotMatch(html,/<del [^>]*>\$250\.00/);
  }
  assert.match(portalPage(ctx,"Proposals"),selectedTotal);
  assert.match(portalPage(ctx,"Proposals"),/<del [^>]*>\$10\.00<\/del> <ins [^>]*>Free<\/ins>/);
  assert.match(proposalList(ctx,[proposal],true),selectedTotal);
  for(const client of [false,true]){
    const html=invoiceCards(ctx,[{invoice,state:"open"}],client);
    const paid=invoiceCards(ctx,[{invoice,state:"paid"}],client);
    assert.match(paid,/Total Paid · USD/);
    assert.match(paid,/<span class="paid-price">\$357\.50<\/span>/);
    assert.doesNotMatch(paid,/\$385\.00/);
    assert.match(html,/<del [^>]*>\$385\.00<\/del> <ins [^>]*>\$357\.50<\/ins>/);
    assert.match(html,/<del [^>]*>\$100\.00<\/del> <ins [^>]*>\$80\.00\/mo<\/ins>/);
  }
});

test("free items show their full original value when known and never bill it",()=>{
  const ctx={price:n=>"$"+n/100,escapeText:String,btn:()=>""};
  const item={name:"Service",qty:1,rate:50};
  const card=(line,discount)=>invoiceCards(ctx,[{invoice:{items:[line],discount},state:"draft"}],false);
  assert.doesNotMatch(card(item),/<del/);
  const free={...item,qty:2.5,free:true,billing:"monthly",discount:{type:"fixed",value:1}};
  assert.match(card(free),/<del [^>]*>\$125<\/del> <ins [^>]*>Free<\/ins>/);
  for(const rate of [0,"",undefined]){
    const html=card({...free,rate});
    assert.doesNotMatch(html,/<del/);
    assert.match(html,/>Free</);
  }
  const bill=amounts({items:[free],tax:"10"});
  assert.equal(bill.lines[0].original,12500);
  assert.equal(bill.lines[0].saved,0);
  assert.equal(bill.total,0);
  assert.equal(bill.cycles[0].renewal,0);
  assert.equal(amounts({items:[{...free,free:false}]}).total,12400);
  assert.match(card({...item,discount:{type:"fixed",value:80}}),/<del [^>]*>\$50<\/del> <ins [^>]*>\$0<\/ins>/);
  assert.equal(card(item,{type:"percent",value:15}).match(/<del /g).length,1);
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

test("client settings limit password changes to a matching active username login",()=>{
  const client={username:"sample",active:true,passwordUid:"uid"};
  const ctx={data:{clients:[client]},uid:"uid",passwordSession:true,escapeText:String};
  const page=()=>portalPage(ctx,"Settings");
  assert.match(page(),/data-action="change-password"/);
  client.passwordUid="different";
  assert.doesNotMatch(page(),/data-action="change-password"/);
  client.passwordUid="uid";
  ctx.passwordSession=false;
  assert.doesNotMatch(page(),/data-action="change-password"/);
  assert.match(page(),/sign back in with your siteYeti username/);
  client.username="";
  assert.match(page(),/Google Account/);
});

test("password changes reject invalid input or a different session before accessing Firebase",async()=>{
  const password="a".repeat(16),currentPassword="b".repeat(16);
  const fields={password,confirmPassword:password,currentPassword};
  assert.doesNotThrow(()=>validateNewPassword(fields));
  for(const bad of ["","short"," "+password,password+" ",currentPassword,"a".repeat(129)])
    assert.throws(()=>validateNewPassword({...fields,password:bad,confirmPassword:bad}));
  assert.throws(()=>validateNewPassword({...fields,confirmPassword:"wrong"}));
  const client={username:"sample",active:true,passwordUid:"uid"};
  const account={uid:"uid",email:"sample@example.invalid",getIdTokenResult:async()=>({signInProvider:"google.com"})};
  await assert.rejects(changeOwnPassword({auth:{currentUser:{}},client,account},fields),/Sign in again/);
  await assert.rejects(changeOwnPassword({auth:{currentUser:account},client,account},fields),/Could not change/);
});

test("client notification settings show the saved state and never offer a recipient override",()=>{
  const ctx={data:{clients:[{email:"client@example.org"}]},escapeText:String};
  const page=()=>portalPage(ctx,"Settings");
  assert.match(page(),/disabled/);
  for(const enabled of [true,false]){
    ctx.notifications={enabled};
    assert.match(page(),new RegExp('aria-checked="'+enabled+'"'));
    assert.match(page(),/client@example.org/);
    assert.doesNotMatch(page(),/<input|disabled/);
  }
  ctx.notifications={enabled:false,pending:true};
  assert.match(page(),/disabled/);
  ctx.notifications={error:true};
  assert.match(page(),/role="alert"/);
  ctx.data.clients[0].email="";
  assert.match(page(),/No email address/);
});

test("private contact information is searchable and shown on each matching card and profile banner",()=>{
  const c={id:"a",name:"Sample",email:"account@example.org",contact:"Avery",active:false};
  const original={contactEmail:" inbox@example.org ",phone:"555-0100",role:"Manager",preferred:"Phone",
    address:"123 Main St\nSuite 4",website:"example.org",details:"Call <after> noon",email:c.email,active:true};
  const info=contactValues(original);
  assert.equal(info.contactEmail,"inbox@example.org");
  assert.equal(info.email,undefined);
  assert.equal(info.active,undefined);
  assert.deepEqual(contactValues({details:"  "}),{});
  assert.throws(()=>contactValues({contactEmail:"bad"}));
  const data={clients:[c,{id:"b",name:"Other",active:false}],clientContacts:[{...info,id:"a"}],
    sites:[],invoices:[],proposals:[],prospects:[]};
  const ctx={data,btn:()=>"",escapeText:v=>String(v??"").replaceAll("<","&lt;")};
  const banner=profile(ctx,c,"Access");
  for(const html of [directory(ctx).html,banner]){
    assert.match(html,/Login: account@example.org/);
    for(const value of Object.values(info))assert(html.includes(ctx.escapeText(value)));
    assert(!html.includes("<after>"));
  }
  const index=searchIndex("Clients",data);
  assert(matchesQuery("suite 555 inbox manager")(index.get("a")));
  assert(!matchesQuery("inbox")(index.get("b")));
  data.prospects=[{id:"a"}];
  assert.match(directory(ctx,true).html,/inbox@example.org/);
  assert.doesNotMatch(directory(ctx).html,/inbox@example.org/);
});
