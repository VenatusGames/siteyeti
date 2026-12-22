import {siteStatus} from "./site-health.js";
import {clientAvatar} from "./client-picture.js";
import {amounts} from "./amounts.js";
import {priceMarkup} from "./price-markup.js";
import {documentBanner,previewLines} from "./document-cards.js";
import {signedCards} from "./signed-contracts.js";
import {selected,needsSignature,needsContract,proposalBadges,proposalStatus} from "./proposals.js";

export const portalSections=["Overview","Sites","Site Portal","Analytics","Documents","Billing","Messages","Settings"];
export const documentTabs=["Proposals","Contracts","Invoices","Signed Documents"];
export function clientDestination(path){
  // The original /contracts link opened the archive of completed agreements.
  if(path==="contracts")return "Signed Documents";
  const slug=path?.replace(/^documents\//,"");
  return [...portalSections,...documentTabs].find(name=>name.toLowerCase().replaceAll(" ","-")===slug)||"Overview";
}
export function clientPortals({clients,sites}){
  const client=clients[0];
  if(!client?.active)return [];
  return sites.filter(s=>s.clientId===client.id&&s.active&&s.kind==="Site"&&s.sitePortal&&s.portalId)
    .sort((a,b)=>a.label.localeCompare(b.label)||a.url.localeCompare(b.url));
}
export function clientSections(portals){
  return portals.length?portalSections:portalSections.filter(name=>name!=="Site Portal");
}
const go=(label,section,style="link")=>'<button class="'+style+'" data-action="portal-nav" data-id="'+section+'">'+label+'</button>';

function proposals({escapeText:h,arrowOut,price},list){
  if(!list.length)return "<p>No proposals awaiting your review.</p>";
  const cards=list.map(p=>{
    const original=JSON.parse(p.snapshot);
    const approved=p.state==="accepted"||p.state==="converted";
    const offer=approved?selected(original,p.choices):original;
    const {lines,total,originalTotal}=amounts(offer);
    const money=n=>price(n,offer.currency);
    const action=p.state==="sent"?"Review":needsSignature(p)?"Sign":needsContract(p)?"Sign contract":"View";
    const issued=offer.issue?new Date(offer.issue+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
    const preview=previewLines(offer,lines,money,h,3);
    const extra=offer.items.length-3;
    const summary=p.state==="declined"?"<small>No invoice created</small>":
      '<div><small>'+(approved?p.clientSignature?"Approved total":"Selected total":"All items")+'</small><strong>'+priceMarkup(money,total,originalTotal)+'</strong></div>';
    return `<a class="offer-tile ${p.state}" data-record="${h(p.id)}" href="#proposal/${encodeURIComponent(p.id)}" aria-label="${action} proposal ${h(offer.number)} · ${proposalStatus(p)}">
      ${documentBanner("Proposal",offer.number,h)}
      <div class="offer-meta proposal-meta">${proposalBadges(p)}<small>${h(issued)}</small></div>
      <div class="offer-lines">${preview}${extra>0?"<small>+ "+extra+" more</small>":""}</div>
      <div class="offer-bottom">${summary}<span class="offer-action">${action}${arrowOut}</span></div>
    </a>`;
  });
  return '<div class="offer-grid">'+cards.join("")+'</div>';
}

function pendingContracts({data,escapeText:h,arrowOut},clientId){
  const pending=data.proposals.filter(p=>p.clientId===clientId&&p.active&&p.contract&&["sent","accepted"].includes(p.state));
  if(!pending.length)return '<p class="contract-empty">No contracts awaiting signatures. Completed agreements are in Signed Documents.</p>';
  return '<div class="offer-grid">'+pending.map(p=>{
    const offer=JSON.parse(p.snapshot);
    const status=needsSignature(p)?"Approve proposal first":needsContract(p)?"Your signature needed":"Awaiting VGDev LLC";
    const action=needsContract(p)?"Sign contract":needsSignature(p)?"Review contract":"View contract";
    return '<a class="offer-tile contract-tile" data-record="'+h(p.id)+'" href="#proposal/'+encodeURIComponent(p.id)+'/contract">'+
      documentBanner("Contract",offer.number,h)+
      '<div class="offer-meta"><span class="tag signature-pending">'+status+'</span></div>'+
      '<div class="contract-excerpt"><h4>'+h(p.contract.title)+'</h4><p>'+h(p.contract.body.slice(0,230).replace(/\s+/g," "))+'</p></div>'+
      '<div class="offer-bottom"><span class="offer-action">'+action+arrowOut+'</span></div></a>';
  }).join("")+'</div>';
}

function analytics({data,escapeText:h,arrowOut},id){
  const site=data.sites.find(s=>s.id===id)||data.sites[0];
  const selector=data.sites.map(s=>'<button data-action="portal-nav" data-id="Analytics" data-site="'+h(s.id)+
    '" aria-pressed="'+(s===site)+'">'+h(s.label)+'</button>').join("");
  let summary="";
  if(site){
    const [label,state]=siteStatus(site.result);
    summary='<div class="split"><div><h2>'+h(site.label)+'</h2><a class="out-link" target="_blank" rel="noopener noreferrer" href="'+
      h(site.url)+'">'+h(new URL(site.url).host)+arrowOut+'</a></div><div><span class="tag '+state+'">'+h(label)+'</span>'+
      '<small>Updated '+h(site.updated?.toDate().toLocaleString()||"recently")+'</small></div></div>';
  }
  return (data.sites.length>1?'<div class="tools site-selector">'+selector+'</div>':"")+
    (site?'<section class="panel site-summary">'+summary+'</section>':"")+
    '<section class="panel traffic"><div class="split"><h2>Website traffic</h2><small>Last 30 days</small></div>'+
    '<div class="traffic-metrics">'+["Visitors","Page views","Avg. visit"].map(label=>'<div><small>'+label+'</small><strong>—</strong></div>').join("")+'</div>'+
    '<div class="traffic-chart"><div><h3>Analytics coming soon</h3><p>Visitor trends will appear here once tracking is connected.</p></div></div></section>'+
    '<div class="wide"><section class="panel"><h2>Top pages</h2><p>No page data yet.</p></section>'+
    '<section class="panel"><h2>Traffic sources</h2><p>No referral data yet.</p></section></div>';
}

export function portalPage(ctx,section,selectedSite){
  const {data,escapeText:h,invoiceList,sites}=ctx;
  const client=data.clients[0];
  const projects=list=>list.length?sites(list):"<p>No active sites or tools yet.</p>";
  const bills=list=>list.length?invoiceList(list):"<p>No invoices yet.</p>";
  const panel=(title,body,more)=>'<section class="panel"><div class="split"><h2>'+title+'</h2>'+
    (more?go("View all",more):"")+'</div>'+body+'</section>';
  if(section==="Settings"){
    const state=ctx.notifications;
    const status=!state?"Loading…":state.error?"Settings unavailable. Reload to try again.":state.pending?"Saving…":state.enabled?"On":"Off";
    const address=client.email?"Email on file · <strong>"+h(client.email)+"</strong>.":"No email address is linked. Contact siteYeti to add one.";
    return `<section class="panel notification-settings">
      <div class="notification-row">
        <h2 id="email-title">Email notifications</h2>
        <button type="button" role="switch" aria-labelledby="email-title" aria-describedby="email-info"
          aria-checked="${!!state?.enabled}" data-action="toggle-notifications" ${!state||state.error||state.pending?"disabled":""}>
          <span aria-hidden="true"></span>${state?.error?"Unavailable":status}
        </button>
      </div>
      <p id="email-info">Save your preference for emails about support replies, invoices, proposals and changes to your sites and tools. Email delivery is pending setup.</p>
      <p>${address} You can always find updates in your portal.</p>
      ${state?.error?'<p role="alert">'+status+'</p>':""}
    </section>`;
  }
  if(section==="Sites")return data.sites.length?projects(data.sites):panel("Sites & tools",projects([]));
  if(section==="Analytics")return analytics(ctx,selectedSite);
  if(section==="Contracts")return '<section class="offer-group"><h2>Pending contracts</h2>'+pendingContracts(ctx,client.id)+'</section>';
  if(section==="Signed Documents")return '<section class="offer-group"><h2>Signed proposals &amp; contracts</h2>'+signedCards(ctx,client.id,true)+'</section>';
  if(section==="Messages")return '<section class="panel support"><h2>Message siteYeti</h2><p>Chat directly with the team managing your sites.</p>'+
    '<div class="thread" aria-live="polite"></div><form id="compose"><textarea placeholder="Write a message…" aria-label="Message" maxlength="4000" required rows="2"></textarea><button class="primary">Send</button></form></section>';
  const pending=data.proposals.filter(p=>needsSignature(p)||needsContract(p));
  const open=data.invoices.filter(i=>i.state==="open");
  const group=(title,list,more=false)=>list.length?
    '<section class="offer-group"><div class="split"><h2>'+title+'</h2>'+(more?go("View all","Proposals"):"")+'</div>'+proposals(ctx,list)+'</section>':
    panel(title,proposals(ctx,list),more?"Proposals":"");
  if(section==="Proposals")return group("Ready for review",pending)+
    (pending.length<data.proposals.length?group("Past proposals",data.proposals.filter(p=>!needsSignature(p)&&!needsContract(p))):"");
  if(section==="Invoices")return data.invoices.length?bills(data.invoices):panel("Your invoices",bills([]));
  const metrics=[["Active sites & tools",data.sites.length,"Sites"],["Proposals to review",pending.length,"Proposals"],["Unpaid invoices",open.length,"Invoices"]];
  return '<section class="portal-hero"><div><small>'+h(client.name)+'</small><h2>Welcome'+(client.contact?", "+h(client.contact):"")+'!</h2>'+
    go('Message siteYeti<span class="unread-count" hidden></span>',"Messages","primary")+'</div>'+
    (client.photo?clientAvatar(client,h):'<img src="assets/yeti-face.svg" alt="">')+'</section>'+
    '<div class="portal-counts">'+metrics.map(([label,count,target])=>go('<strong>'+count+'</strong>'+label,target,"portal-count")).join("")+'</div>'+
    panel("Sites & tools",projects(data.sites.slice(0,3)),"Sites")+
    '<div class="'+(pending.length>1||data.invoices.length>1?"offer-stack":"wide")+'">'+group("Ready for review",pending.slice(0,3),true)+
    (data.invoices.length?'<section class="offer-group"><div class="split"><h2>Recent invoices</h2>'+go("View all","Invoices")+'</div>'+bills(data.invoices.slice(0,3))+'</section>':
      panel("Recent invoices",bills([]),"Invoices"))+'</div>';
}
