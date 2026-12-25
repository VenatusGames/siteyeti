import {needsSignature,proposalList} from "./proposals.js";
import {clientSignatureQueue} from "./portal.js";
import {siteStatus} from "./site-health.js";

// A read receipt only says someone looked. Any staff reply clears the
// conversation from the shared queue until the next client message.
export function pendingSupport({clients,rooms},inbox){
  const owners=new Map(clients.map(c=>[c.id,c]));
  const pending=[];
  let loading=false;
  for(const room of rooms){
    const client=owners.get(room.clientId);
    if(!client||!room.active||room.archived)continue;
    const latest=inbox.get(room.id)?.latest;
    if(latest===undefined)loading=true;
    if(latest?.staff===false)pending.push({id:room.id,name:client.name,message:latest});
  }
  pending.sort((a,b)=>(a.message.updated?.toMillis()||0)-(b.message.updated?.toMillis()||0));
  return {pending,loading};
}

export function siteWarnings(sites,checks){
  return sites.flatMap(site=>{
    const check=checks.get(site.id);
    const local=check?.url===site.url?check:null;
    const [label,state]=siteStatus(local?.unsaved||site.result);
    return state==="bad"?[{site,label,checking:!!local?.running&&!local.automatic}]:[];
  });
}

const shortTime=new Intl.DateTimeFormat("en-US",{hour:"numeric",minute:"2-digit",timeZoneName:"short"});
const fullDate=new Intl.DateTimeFormat("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"});
const messageTime=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
export function refreshClock(){
  const clock=document.querySelector(".overview-clock");
  if(!clock)return;
  const now=new Date();
  clock.dateTime=now.toISOString();
  clock.querySelector("strong").textContent=shortTime.format(now);
  clock.querySelector("span").textContent=fullDate.format(now);
}

function task(h,action,id,title,detail,verb){
  return '<button class="task-row" data-action="'+action+'" data-id="'+h(id)+'"><span><strong>'+h(title)+
    '</strong><small>'+h(detail)+'</small></span><b>'+verb+'</b></button>';
}
function taskPanel(ctx,type,title,icon,destination,count,body){
  return '<div class="task-panel '+type+'"><button class="task-header" data-action="nav" data-id="'+destination+'" title="View '+destination+'">'+
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+ctx.paths[icon]+'"/></svg>'+
    title+'<span class="task-count">'+count+'</span></button><div class="task-rows">'+body+'</div></div>';
}
export function paintSupport(data,inbox,failed,h){
  const widget=document.querySelector(".task-panel.replies");
  if(!widget)return;
  const {pending,loading}=pendingSupport(data,inbox);
  widget.querySelector(".task-count").textContent=failed||loading?"…":pending.length;
  const contents=pending.map(({id,name,message})=>{
    const stamp=message.updated?.toDate();
    const date=stamp?messageTime.format(stamp)+" · ":"";
    return task(h,"room",id,name,date+message.body.slice(0,140),"Reply");
  }).join("");
  const info=failed?"Some conversations couldn’t sync. Reload to retry.":loading?"Checking messages…":!pending.length?"No clients waiting for a reply.":"";
  const list=widget.querySelector(".task-rows");
  const markup=contents+(info?"<p>"+info+"</p>":"");
  if(list.innerHTML!==markup)list.innerHTML=markup;
}

// Extend each section's existing navigation button over its unused space.
// Leave links, note editors and individual record actions in control.
export function overviewShortcut(target){
  if(target.closest("button,a,input,textarea,select,label")||!window.getSelection()?.isCollapsed)return null;
  const panel=target.closest(".task-panel,.overview-summary>.panel,.planning-widget,.overview-lists>.panel,.portal .invoice-tile,.portal .panel,.portal .offer-group");
  if(panel?.matches(".invoice-tile"))return panel.querySelector('[data-action="edit"]');
  return panel?.querySelector(":scope > .task-header, :scope > .split [data-action=nav], :scope > .split [data-action=portal-nav]");
}

export function attentionTasks(ctx,queue,checks,online,full=false){
  const {data,btn,escapeText:h}=ctx;
  const names=new Map(data.clients.map(c=>[c.id,c.name]));
  const signatureRows=({waiting,invoiceActions})=>waiting.map(p=>{
    const offer=JSON.parse(p.snapshot);
    const kind=needsSignature(p)?"Proposal":"Contract";
    return task(h,"proposal-open",p.id,names.get(p.clientId)||offer.client,kind+" · "+offer.number,"Review");
  }).concat(invoiceActions.map(r=>
    task(h,"edit",r.id,names.get(r.clientId)||r.invoice.client,"Invoice · "+r.invoice.number,"Review")));
  const approvals=signatureRows(queue);
  const clientQueue=clientSignatureQueue(data,names);
  const clientRows=signatureRows(clientQueue);
  const warnings=siteWarnings(data.sites,checks);
  const issues=warnings.map(({site,label,checking})=>
    task(h,"check-warning",site.id,site.label||new URL(site.url).host,online?label:"Offline · Saved "+label,checking?"Checking…":"Check")).join("");
  return '<section class="panel task-grid'+(full?' task-page':'')+'">'+
    (full?"":'<div class="split"><h2>Needs Attention</h2>'+btn("View All","nav","Needs Attention","link")+'</div>')+
    taskPanel(ctx,"replies","Unanswered Support","Messages","Messages","…","<p>Checking messages…</p>")+
    taskPanel(ctx,"approvals","Admin to Sign","Documents","Documents",approvals.length,approvals.join("")||"<p>No admin signatures needed.</p>")+
    taskPanel(ctx,"client-signatures","Client to Sign","Documents",clientQueue.waiting.length||!clientRows.length?"Proposals":"Invoices",clientRows.length,
      clientRows.join("")||"<p>No client signatures needed.</p>")+
    taskPanel(ctx,"warnings","Site Warnings","Sites","Sites",warnings.length,
      issues||(!online?"<p>Offline · No saved warnings.</p>":data.sites.length?"<p>No warnings in the latest checks.</p>":"<p>No sites monitored yet.</p>"))+
    '</section>';
}

export function adminOverview(ctx,queue,metrics,checks,online){
  const {data,btn,sites,invoiceList}=ctx;
  const heading=(title,action,destination)=>'<div class="split"><h2>'+title+'</h2>'+btn(action,"nav",destination,"link")+'</div>';
  return '<div class="overview-summary"><section class="panel overview-finance">'+heading("Financial Summary","Revenue","Revenue")+metrics+'</section>'+
    attentionTasks(ctx,queue,checks,online)+'</div><section class="panel planning-widget" aria-label="Planning Notes"></section>'+
    '<div class="overview-lists"><section class="panel">'+heading("Recent Proposals","View All","Proposals")+
    proposalList(ctx,data.proposals.slice(0,4))+'</section><section class="panel">'+heading("Recent Invoices","View All","Invoices")+
    invoiceList(data.invoices.slice(0,4),true)+'</section><section class="panel">'+heading("Site Health","Manage","Sites")+
    sites(data.sites.slice(0,4))+'</section></div>'+
    '<div class="overview-shortcuts" role="group" aria-label="Quick Actions">'+
    btn("+ New Client","client-new")+btn("+ New Proposal","proposal-new","","primary")+'</div>';
}
