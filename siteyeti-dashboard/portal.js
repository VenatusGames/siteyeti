import {siteStatus} from "./site-health.js";
import {payable} from "./functions/billing-core.js";
import {clientAvatar} from "./client-picture.js";
import {amounts} from "./amounts.js";
import {priceMarkup} from "./price-markup.js";
import {documentBanner,previewLines,invoiceProgress,attachedContract} from "./document-cards.js";
import {signedCards} from "./signed-contracts.js";
import {selected,needsSignature,needsContract,needsStudio,proposalBadges,proposalStatus} from "./proposals.js";

export const portalSections=["Overview","Sites","Site Portal","Analytics","Documents","Files","Billing","Messages","Settings"];
export const adminDocumentTabs=["Proposals","Invoices","Signed Documents","Templates"];
export const clientDocumentTabs=["Proposals","Invoices","Signed Documents"];
export const needsClientReview=p=>needsSignature(p)||needsContract(p);
const openInvoice=r=>r.state==="open"&&["open","failed","action"].includes(r.settlement?.status||"open");
// The admin overview tracks missing client signatures across profiles.
// A signed invoice awaiting payment belongs only in the client's action queue.
export function clientSignatureQueue({proposals,invoices},clients){
  const waiting=proposals.filter(p=>clients.has(p.clientId)&&p.active&&needsClientReview(p));
  const invoiceActions=invoices.filter(r=>clients.has(r.clientId)&&openInvoice(r)&&invoiceProgress(r,true).canSign);
  return {waiting,invoiceActions};
}

// Count each proposal and its attached contract as one document. The client
// subscriptions are already scoped, but keep the queue scoped during sign-in too.
export function documentQueue({proposals,invoices},clientId){
  const client=!!clientId;
  const waiting=proposals.filter(p=>client
    ?p.clientId===clientId&&p.active&&needsClientReview(p)
    :needsStudio(p));
  const invoiceActions=[];
  for(const r of invoices){
    if((client&&r.clientId!==clientId)||!openInvoice(r))continue;
    const {canSign,ready}=invoiceProgress(r,client);
    if(canSign||(client&&ready&&r.amount>0))invoiceActions.push(r);
  }
  const bills=invoiceActions.length;
  return {waiting,invoiceActions,counts:{Proposals:waiting.length,Invoices:bills},total:waiting.length+bills,
    firstTab:!waiting.length&&bills?"Invoices":"Proposals"};
}
export function clientDestination(path){
  // The original /contracts link opened the archive of completed agreements.
  if(path==="contracts")return "Signed Documents";
  if(path==="documents/contracts")return "Proposals";
  const slug=path?.replace(/^documents\//,"");
  return [...portalSections,...clientDocumentTabs].find(name=>name.toLowerCase().replaceAll(" ","-")===slug)||"Overview";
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
    const action=p.state==="sent"?"Review":needsSignature(p)?"Sign":needsContract(p)?"Sign Contract":"View";
    const issued=offer.issue?new Date(offer.issue+"T12:00:00").toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}):"";
    const limit=p.contract?2:3;
    const preview=previewLines(offer,lines,money,h,limit);
    const extra=offer.items.length-limit;
    const agreement=attachedContract(p.contract,h);
    const summary=p.state==="declined"?"<small>No invoice created</small>":
      '<div><small>'+(approved?p.clientSignature?"Approved Total":"Selected Total":"All Items")+'</small><strong>'+priceMarkup(money,total,originalTotal)+'</strong></div>';
    return `<a class="offer-tile ${p.state}" data-record="${h(p.id)}" href="#proposal/${encodeURIComponent(p.id)}" aria-label="${action} proposal ${h(offer.number)}${p.contract?" · "+h(p.contract.title):""} · ${proposalStatus(p)}">
      ${documentBanner("Proposal",offer.number,h)}
      <div class="offer-meta proposal-meta">${proposalBadges(p)}<small>${h(issued)}</small></div>
      <div class="offer-lines">${agreement}${preview}${extra>0?"<small>+ "+extra+" more</small>":""}</div>
      <div class="offer-bottom">${summary}<span class="offer-action">${action}${arrowOut}</span></div>
    </a>`;
  });
  return '<div class="offer-grid">'+cards.join("")+'</div>';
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
    '<section class="panel traffic"><div class="split"><h2>Website Traffic</h2><small>Last 30 Days</small></div>'+
    '<div class="traffic-metrics">'+["Visitors","Page Views","Avg. Visit"].map(label=>'<div><small>'+label+'</small><strong>—</strong></div>').join("")+'</div>'+
    '<div class="traffic-chart"><div><h3>Analytics Coming Soon</h3><p>Visitor trends will appear here once tracking is connected.</p></div></div></section>'+
    '<div class="wide"><section class="panel"><h2>Top Pages</h2><p>No page data yet.</p></section>'+
    '<section class="panel"><h2>Traffic Sources</h2><p>No referral data yet.</p></section></div>';
}

export function portalPage(ctx,section,selectedSite){
  const {data,escapeText:h,invoiceList,sites}=ctx;
  const client=data.clients[0];
  const projects=list=>list.length?sites(list):"<p>No active sites or tools yet.</p>";
  const bills=list=>list.length?invoiceList(list):"<p>No invoices yet.</p>";
  const panel=(title,body,more)=>'<section class="panel"><div class="split"><h2>'+title+'</h2>'+
    (more?go("View All",more):"")+'</div>'+body+'</section>';
  if(section==="Files")return '<section class="file-library" aria-label="Shared Files"></section>';
  if(section==="Settings"){
    const state=ctx.notifications;
    const status=!state?"Loading…":state.error?"Settings unavailable. Reload to try again.":state.pending?"Saving…":state.enabled?"On":"Off";
    const address=client.email?"Email on file · <strong>"+h(client.email)+"</strong>.":"No email address is linked. Contact siteYeti to add one.";
    const login=ctx.passwordSession&&client.active&&client.username&&client.passwordUid===ctx.uid;
    const note=login?"Use your current password to choose a new one. If you forgot it, contact siteYeti for a reset.":
      client.username?"To change your portal password, sign out and sign back in with your siteYeti username instead of Google.":
      "You sign in with Google. Manage your password in your Google Account.";
    return `<section class="panel notification-settings">
      <div class="split"><h2>Login &amp; Security</h2>
        ${login?'<button class="primary" data-action="change-password">Change Password</button>':""}
      </div>
      ${client.username?'<p>Username · <strong>@'+h(client.username)+'</strong></p>':""}
      <p>${note}</p>
    </section><section class="panel notification-settings">
      <div class="notification-row">
        <h2 id="email-title">Email Notifications</h2>
        <button type="button" role="switch" aria-labelledby="email-title" aria-describedby="email-info"
          aria-checked="${!!state?.enabled}" data-action="toggle-notifications" ${!state||state.error||state.pending?"disabled":""}>
          <span aria-hidden="true"></span>${state?.error?"Unavailable":status}
        </button>
      </div>
      <p id="email-info">Manage reminders for upcoming, due and overdue bills and other portal updates. Delivery requires a linked email address and an active email service.</p>
      <p>${address} You can always find updates in your portal.</p>
      ${state?.error?'<p role="alert">'+status+'</p>':""}
    </section>`;
  }
  if(section==="Sites")return data.sites.length?projects(data.sites):panel("Sites & Tools",projects([]));
  if(section==="Analytics")return analytics(ctx,selectedSite);
  if(section==="Signed Documents")return '<section class="offer-group"><h2>Signed Proposals &amp; Contracts</h2>'+signedCards(ctx,client.id,true)+'</section>';
  if(section==="Messages")return '<section class="panel support"><div class="split"><div><h2>Message siteYeti</h2><p>Chat directly with the team managing your sites.</p></div>'+
    '<button type="button" class="call-support" disabled><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 3h4l2 5-3 2a15 15 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2Z"/></svg>Call Support <span class="tag">Coming Soon</span></button></div>'+
    '<div class="thread" aria-live="polite"></div><form id="compose"><textarea placeholder="Write a message…" aria-label="Message" maxlength="4000" required rows="2"></textarea><button class="primary">Send</button></form></section>';
  const pending=data.proposals.filter(needsClientReview);
  const open=data.invoices.filter(payable);
  const group=(title,list,more=false)=>list.length?
    '<section class="offer-group"><div class="split"><h2>'+title+'</h2>'+(more?go("View All","Proposals"):"")+'</div>'+proposals(ctx,list)+'</section>':
    panel(title,proposals(ctx,list),more?"Proposals":"");
  if(section==="Proposals"){
    const waiting=data.proposals.filter(needsStudio);
    const past=data.proposals.filter(p=>!needsClientReview(p)&&!needsStudio(p));
    return (pending.length||!data.proposals.length?group("Ready for Review",pending):"")+
      (waiting.length?group("Awaiting VGDev LLC Signature",waiting):"")+
      (past.length?group("Past Proposals",past):"");
  }
  if(section==="Invoices")return data.invoices.length?bills(data.invoices):panel("Your Invoices",bills([]));
  const metrics=[["Active Sites & Tools",data.sites.length,"Sites"],["Proposals to Review",pending.length,"Proposals"],["Unpaid Invoices",open.length,"Invoices"]];
  return '<section class="portal-hero"><div><small>'+h(client.name)+'</small><h2>Welcome'+(client.contact?", "+h(client.contact):"")+'!</h2>'+
    go('Message siteYeti<span class="unread-count" hidden></span>',"Messages","primary")+'</div>'+
    (client.photo?clientAvatar(client,h):'<img class="portal-sled" src="assets/siteyeti.svg" alt="">')+'</section>'+
    (ctx.billingSummary?.(ctx,client.id,true)||"")+
    '<div class="portal-counts">'+metrics.map(([label,count,target])=>go('<strong>'+count+'</strong>'+label,target,"portal-count")).join("")+'</div>'+
    panel("Sites & Tools",projects(data.sites.slice(0,3)),"Sites")+
    '<div class="'+(pending.length>1||data.invoices.length>1?"offer-stack":"wide")+'">'+group("Ready for Review",pending.slice(0,3),true)+
    (data.invoices.length?'<section class="offer-group"><div class="split"><h2>Recent Invoices</h2>'+go("View All","Invoices")+'</div>'+bills(data.invoices.slice(0,3))+'</section>':
      panel("Recent Invoices",bills([]),"Invoices"))+'</div>';
}
