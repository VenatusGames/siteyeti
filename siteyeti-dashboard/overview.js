import {proposalList} from "./proposals.js";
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
    return state==="bad"?[{site,label,checking:!!local?.running}]:[];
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
  return '<section class="panel task-panel '+type+'"><div class="task-header"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+ctx.paths[icon]+'"/></svg>'+
    '<h3>'+title+'</h3><span class="task-count">'+count+'</span></div><div class="task-rows">'+body+'</div>'+
    ctx.btn("View "+destination.toLowerCase(),"nav",destination,"link")+'</section>';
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

export function adminOverview(ctx,queue,metrics,checks,online){
  const {data,btn,escapeText:h,sites,invoiceList}=ctx;
  const names=new Map(data.clients.map(c=>[c.id,c.name]));
  const approvals=queue.waiting.map(p=>{
    const offer=JSON.parse(p.snapshot);
    return task(h,"proposal-open",p.id,names.get(p.clientId)||offer.client,"Contract · "+offer.number,"Review");
  }).concat(queue.invoiceActions.map(r=>
    task(h,"edit",r.id,names.get(r.clientId)||r.invoice.client,"Invoice · "+r.invoice.number,"Review")));
  const warnings=siteWarnings(data.sites,checks);
  const issues=warnings.map(({site,label,checking})=>
    task(h,"check-warning",site.id,site.label||new URL(site.url).host,label,checking?"Checking…":"Check")).join("");
  const heading=(title,action,destination)=>'<div class="split"><h2>'+title+'</h2>'+btn(action,"nav",destination,"link")+'</div>';
  return '<div class="overview-today"><time class="overview-clock"><strong></strong><span></span></time>'+
    '<div class="tools">'+btn("+ New client","client-new")+btn("+ New invoice","create","","primary")+'</div></div>'+
    metrics+'<section class="task-grid" aria-label="Needs attention">'+
    taskPanel(ctx,"replies","Unanswered Support","Messages","Messages","…","<p>Checking messages…</p>")+
    taskPanel(ctx,"approvals","Awaiting Signature","Documents","Documents",approvals.length,approvals.join("")||"<p>No documents need your signature.</p>")+
    taskPanel(ctx,"warnings","Site Warnings","Sites","Sites",warnings.length,
      (!online?"<p>Offline · Showing saved checks.</p>":"")+(issues||(data.sites.length?"<p>No warnings in the latest checks.</p>":"<p>No sites monitored yet.</p>")))+
    '</section><section class="panel planning-widget" aria-label="Planning Notes"></section>'+
    '<div class="overview-lists"><section class="panel">'+heading("Recent Proposals","View all","Proposals")+
    proposalList(ctx,data.proposals.slice(0,3))+'</section><section class="panel">'+heading("Site Health","Manage","Sites")+
    sites(data.sites.slice(0,4))+'</section></div>'+
    '<section class="offer-group">'+heading("Recent Invoices","View all","Invoices")+invoiceList(data.invoices.slice(0,4))+'</section>';
}
