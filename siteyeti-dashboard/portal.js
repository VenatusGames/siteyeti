import {siteStatus} from "./site-health.js";

export const portalSections=["Overview","Sites","Analytics","Proposals","Invoices","Messages"];
const status={sent:"Needs review",accepted:"Approved",declined:"Declined",converted:"Invoiced"};
const go=(label,section,style="link")=>'<button class="'+style+'" data-action="portal-nav" data-id="'+section+'">'+label+'</button>';

function proposals({escapeText:h,arrowOut},list){
  return list.map(p=>{
    const offer=JSON.parse(p.snapshot);
    const pending=p.state==="sent";
    return '<div class="row"><div><strong>'+h(offer.number)+'</strong><small>'+h(offer.items[0]?.name)+
      (p.count>1?" + "+(p.count-1)+" more":"")+'</small></div><div class="tools">'+
      '<span class="tag '+(pending?"open":p.state==="declined"?"bad":"paid")+'">'+status[p.state]+'</span>'+
      '<a class="out-link" href="#proposal/'+encodeURIComponent(p.id)+'">'+(pending?"Review":"View")+arrowOut+'</a></div></div>';
  }).join("")||"<p>No proposals awaiting your review.</p>";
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
  if(section==="Sites")return data.sites.length?projects(data.sites):panel("Sites & tools",projects([]));
  if(section==="Analytics")return analytics(ctx,selectedSite);
  if(section==="Messages")return '<section class="panel support"><h2>Message siteYeti</h2><p>Chat directly with the team managing your sites.</p>'+
    '<div class="thread" aria-live="polite"></div><form id="compose"><textarea placeholder="Write a message…" aria-label="Message" maxlength="4000" required rows="2"></textarea><button class="primary">Send</button></form></section>';
  const pending=data.proposals.filter(p=>p.state==="sent");
  const open=data.invoices.filter(i=>i.state==="open");
  if(section==="Proposals")return panel("Ready for review",proposals(ctx,pending))+
    (pending.length<data.proposals.length?panel("Past proposals",proposals(ctx,data.proposals.filter(p=>p.state!=="sent"))):"");
  if(section==="Invoices")return panel("Your invoices",bills(data.invoices));
  const metrics=[["Active sites & tools",data.sites.length,"Sites"],["Proposals to review",pending.length,"Proposals"],["Unpaid invoices",open.length,"Invoices"]];
  return '<section class="portal-hero"><div><small>'+h(client.name)+'</small><h2>Welcome'+(client.contact?", "+h(client.contact):"")+'!</h2>'+
    go("Message siteYeti","Messages","primary")+'</div><img src="assets/yeti-face.svg" alt=""></section>'+
    '<div class="portal-counts">'+metrics.map(([label,count,target])=>go('<strong>'+count+'</strong>'+label,target,"portal-count")).join("")+'</div>'+
    panel("Sites & tools",projects(data.sites.slice(0,3)),"Sites")+
    '<div class="wide">'+panel("Ready for review",proposals(ctx,pending.slice(0,3)),"Proposals")+
    panel("Recent invoices",bills(data.invoices.slice(0,3)),"Invoices")+'</div>';
}
