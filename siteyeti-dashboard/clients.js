import {contactFields,contactIndex,contactSummary,contactValues} from "./client-contact.js";
import {doc,collection,query,where,onSnapshot,getDocs,runTransaction,addDoc,setDoc,serverTimestamp} from "firebase/firestore";
import {liveRows} from "./workspace-data.js";
import {clientBalances} from "./client-balances.js";
import {clientFinances} from "./revenue.js";
import {changeCredentials,changeOwnPassword} from "./credentials.js";
import {proposalList} from "./proposals.js";
import {signedCards,signedFor} from "./signed-contracts.js";
import {confirmRemoval} from "./confirm-removal.js";
import {bindPicture,clientAvatar,pictureFields} from "./client-picture.js";

const $=selector=>document.querySelector(selector);
const portalLink=id=>location.origin+location.pathname+"#client/"+id;

export async function ownProfile(db,account,password){
  const match=password?where("passwordUid","==",account.uid):where("email","==",account.email);
  const results=await getDocs(query(collection(db,"clients"),match,where("active","==",true)));
  return results.size===1?results.docs[0].id:null;
}

export function watchPortal(ctx,id,subscriptions,render){
  const {data,db,blocked}=ctx;
  const listen=(ref,fn)=>subscriptions.push(onSnapshot(ref,fn,blocked));
  listen(doc(db,"clients",id),snap=>{
    if(!snap.data()?.active)return blocked();
    data.clients=[{...snap.data(),id}];
    render("clients");
  });
  const streams={
    billPlans:[],
    autopayRequests:[where("requested","==",true)],
    invoices:[where("state","in",["open","paid"])],
    sites:[where("active","==",true)],
    proposals:[where("active","==",true),where("state","in",["sent","accepted","declined","converted"])]
  };
  for(const [key,filters] of Object.entries(streams)){
    const rows=liveRows(key);
    listen(query(collection(db,key),where("clientId","==",id),...filters),snap=>{
      data[key]=rows(snap);
      render(key);
    });
  }
}
function identity(c,h,editable=false){
  const avatar=clientAvatar(c,h);
  const picture=editable?`<button type="button" class="edit-picture" data-action="client-picture" data-id="${h(c.id)}" aria-label="Edit Profile Picture" title="Edit Profile Picture">
    ${avatar}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/></svg></button>`:avatar;
  const name=editable?h(c.name):'<button type="button" class="profile-open" data-action="client-open" data-id="'+h(c.id)+
    '" aria-label="View Profile for '+h(c.name)+'">'+h(c.name)+'</button>';
  return '<div class="identity">'+picture+'<div><h2>'+name+'</h2>'+
    (c.contact?'<p>'+h(c.contact)+'</p>':'')+'<small>'+h([c.email&&"Login: "+c.email,c.username&&"@"+c.username].filter(Boolean).join(" · ")||"No login assigned")+'</small></div></div>';
}
function access(c){
  return '<span class="tag '+(c.active?"paid":"")+'">'+(c.active?"Portal enabled":"Portal disabled")+'</span>';
}
function balanceBadge({escapeText:h,price},id,balance){
  if(!balance?.late.length)return '<span class="balance-clear">No overdue bills</span>';
  const amounts=[...balance.totals].sort().map(([currency,n])=>price(n,currency)+" "+currency).join(" · ");
  const days=balance.days;
  return '<button class="balance-late" data-action="profile-overdue" data-id="'+h(id)+'" title="View Overdue Invoices">'+
    '<span><b>'+balance.late.length+' overdue</b> · '+(balance.late.length>1?"Oldest ":"")+days+' day'+(days===1?"":"s")+' late</span>'+
    '<strong>'+h(amounts)+'</strong></button>';
}

export function directory(ctx,potential=false){
  const {data,escapeText:h}=ctx;
  const balances=clientBalances(data.invoices);
  const leads=new Set(data.prospects?.map(p=>p.id));
  const clients=data.clients.filter(c=>leads.has(c.id)===potential).sort((a,b)=>a.name.localeCompare(b.name));
  const tab=(label,id,selected)=>'<button data-action="directory-tab" data-id="'+id+'" aria-pressed="'+selected+'">'+
    label+' <span>'+(selected?clients.length:data.clients.length-clients.length)+'</span></button>';
  const tabs=tab("Clients","clients",!potential)+tab("Potential Clients","potential",potential);
  const siteCounts=new Map();
  for(const s of data.sites)if(s.active)siteCounts.set(s.clientId,(siteCounts.get(s.clientId)||0)+1);
  const contacts=contactIndex(data);
  const cards=clients.map(c=>{
    const active=siteCounts.get(c.id)||0;
    const balance=balances.get(c.id);
    return '<article class="panel profile-card" data-record="'+h(c.id)+'">'+identity(c,h)+contactSummary(contacts.get(c.id),h,true)+'<div class="counts"><span><b>'+active+'</b> Active sites & tools</span><span><b>'+(balance?.unpaid||0)+'</b> Unpaid</span></div>'+
      '<div class="split">'+(potential?'<span class="tag prospect-badge">Potential Client</span>':"")+access(c)+balanceBadge(ctx,c.id,balance)+'</div></article>';
  }).join("");
  const old=potential?[]:[...new Set(data.invoices.filter(i=>!i.clientId).map(i=>i.invoice.client.trim()).filter(Boolean))];
  const empty=potential?'<h2>No Potential Clients Yet</h2><p>Create a potential client or turn on Potential Client in Edit Profile.</p>':
    '<h2>Create Your First Client</h2><p>Manage portal access, projects, invoices and messages in one profile.</p>';
  const html=(cards?'<div class="profiles">'+cards+'</div>':'<div class="panel empty"><img src="assets/yeti-face.svg" alt="">'+empty+'</div>')+
    (old.length?'<div class="panel"><h2>Unlinked Invoice Names</h2><p>Use Link Invoice in a profile to assign previous work.</p>'+old.map(h).join(" · ")+'</div>':"");
  return {tabs,html};
}

const profileTabs=["Overview","Billing","Documents","Files","Sites & Tools","Work","Notes","Messages","Emails","Demos","Access"];
export const isProspect=(data,id)=>!!data.prospects?.some(row=>row.id===id);
export function profile(ctx,c,view="Overview"){
  const {data,escapeText:h,btn,invoiceList,paths}=ctx;
  const linked=list=>list.filter(r=>r.clientId===c.id);
  const bills=linked(data.invoices);
  const balance=clientBalances(bills).get(c.id);
  const late=balance?.late||[];
  const projects=linked(data.sites);
  const proposals=linked(data.proposals);
  const current=view==="Overdue"?"Billing":view==="Signed"?"Documents":view;
  const tab=(id,label,selected)=>'<button data-action="profile-tab" data-id="'+h(id)+'" aria-pressed="'+(id===selected)+'">'+h(label)+
    (id==="Messages"?'<span data-profile-chat="'+h(c.id)+'" class="unread-count" hidden></span>':"")+'</button>';
  const head=(label,controls="")=>'<div class="split"><h2>'+label+'</h2><div class="tools">'+controls+'</div></div>';
  const addInvoice=btn("+ New Invoice","client-invoice",c.id,"primary");
  const addProposal=btn("+ New Proposal","client-offer",c.id);
  const potential=isProspect(data,c.id);
  const header='<section class="panel profile"><div class="split">'+identity(c,h,true)+
    '<div class="profile-status">'+balanceBadge(ctx,c.id,balance)+access(c)+'</div></div>'+contactSummary(contactIndex(data).get(c.id),h)+'</section>'+
    '<div class="finance-tabs profile-tabs" role="group" aria-label="Client Profile">'+profileTabs.map(id=>tab(id,id,current)).join("")+'</div>';
  let body;
  if(current==="Billing"){
    const overdue=view==="Overdue";
    const rows=overdue?[...late].sort((a,b)=>a.invoice.due.localeCompare(b.invoice.due)):bills;
    const summary=ctx.billingSummary(ctx,c.id,false);
    body=summary+'<section class="panel profile-pane">'+head("Invoices",(!summary?btn("Manage Billing","billing-client",c.id):"")+
      btn("View Expenses","expense-client",c.id)+btn("Link Invoice","client-assign",c.id)+addInvoice)+
      '<div class="finance-tabs profile-filters">'+tab("Billing","All ("+bills.length+")",view)+tab("Overdue","Overdue ("+late.length+")",view)+'</div>'+
      (rows.length?invoiceList(rows):'<p>'+(overdue?"No overdue invoices.":"No invoices yet.")+'</p>')+'</section>';
  }else if(current==="Documents"){
    body='<section class="panel profile-pane"><div class="split"><div class="finance-tabs profile-filters">'+
      tab("Documents","Proposals & Contracts",view)+tab("Signed","Signed Documents",view)+'</div><div class="tools">'+
      btn("Invoices","profile-tab","Billing")+addProposal+'</div></div>'+
      (view==="Signed"?signedCards(ctx,c.id):proposalList(ctx,proposals,true))+'</section>';
  }else if(current==="Files"){
    body='<section class="file-library" aria-label="Client Files"></section>';
  }else if(current==="Sites & Tools"){
    body='<section class="panel profile-pane">'+head("Sites & Tools",btn("+ Add Site or Tool","client-asset",c.id))+
      (projects.length?ctx.sites(projects,true):'<p>No sites or tools yet.</p>')+'</section>';
  }else if(current==="Emails"||current==="Demos"){
    body='<section class="panel client-outreach" aria-label="'+current+'"></section>';
  }else if(current==="Work"){
    body='<section class="panel client-work" aria-label="Services, Purchases and Responsibilities"></section>';
  }else if(current==="Notes"){
    body='<section class="panel client-notes" aria-label="Client Notes"></section>';
  }else if(current==="Messages"){
    const old=data.rooms.filter(r=>c.email&&!r.clientId&&r.email===c.email);
    body='<section class="panel">'+head("Correspondence",c.email?btn("Email Client","email-client",c.id):"")+
      (old.length?'<div class="tools">'+old.map(r=>btn("Earlier Chat · "+r.email,"room",r.id,"link")).join("")+'</div>':"")+
      '<div class="thread" aria-live="polite"></div><form id="compose"><textarea placeholder="Write a message…" aria-label="Message" maxlength="4000" required rows="2"></textarea><button class="primary">Send</button></form></section>';
  }else if(current==="Access"){
    body='<section class="panel profile-pane">'+head("Portal Access",btn("Edit Profile","client-edit",c.id))+
      '<div class="tools">'+(!c.email?btn("Add Login Email","client-add-email",c.id):"")+
      btn(c.username?"Manage Login & Reset Password":"Set Username & Password","client-credentials",c.id,c.username?"":"primary")+
      (c.active?btn("Copy Portal Link","client-link",c.id):"")+
      (c.email||c.username?btn(c.active?"Disable Access":"Enable Access","client-toggle",c.id,"link"):"")+'</div>'+
      '<div class="row">'+btn("Delete Client","client-delete",c.id,"link danger")+'</div></section>';
  }else{
    const widget=(key,icon,title,detail)=>'<button class="panel profile-widget" data-action="profile-tab" data-id="'+h(key)+'">'+
      '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[icon]+'"/></svg><strong>'+h(title)+'</strong><small>'+h(detail)+'</small></button>';
    const active=linked(data.billPlans).filter(p=>p.state==="active").length;
    body=clientFinances(ctx,c.id)+'<div class="split"><h2>At a Glance</h2><div class="tools">'+btn("Edit Profile","client-edit",c.id)+
      (c.email?btn("Email Client","email-client",c.id):"")+addProposal+addInvoice+'</div></div><div class="profile-widgets">'+
      widget("Billing","Billing","Billing",(balance?.unpaid||0)+" unpaid · "+active+" active schedule"+(active===1?"":"s"))+
      widget("Documents","Documents","Documents",proposals.length+(proposals.length===1?" proposal":" proposals")+" · "+signedFor(data,c.id,false).length+" signed")+
      widget("Files","Files","Files","Share files and deliverables")+
      widget("Sites & Tools","Sites","Sites & Tools",projects.filter(p=>p.active).length+" active · "+projects.length+" total")+
      widget("Work","Products","Client Work","Services, Purchases & Responsibilities")+
      widget("Notes","Planning","Client Notes","Private notes for your team")+
      widget("Messages","Messages","Messages","View Conversation & Reply")+
      widget("Emails","Email","Sent Emails","View or log correspondence")+
      widget("Demos","Demos","Linked Demos",potential?"Link a demo or copy its URL":"Review linked demos")+'</div>';
  }
  return header+body;
}

export function form(title,html,save){
  const box=document.createElement("dialog");
  box.className="product-dialog client-dialog";
  box.innerHTML='<h2>'+title+'</h2><form>'+html+'<p role="alert" class="danger"></p><footer><button type="button" class="cancel">Cancel</button><button class="primary">Save</button></footer></form>';
  document.body.append(box);
  box.querySelector(".cancel").onclick=()=>box.close();
  box.onclose=()=>box.remove();
  box.querySelector("form").onsubmit=async e=>{
    e.preventDefault();
    const submit=box.querySelector(".primary");
    submit.disabled=true;
    try{
      await save(Object.fromEntries(new FormData(e.target)));
      box.close();
    }catch(error){box.querySelector("[role=alert]").textContent=error.message;}
    finally{submit.disabled=false;}
  };
  box.showModal();
  return box;
}
async function setPotential(ctx,tx,id,potential){
  const ref=doc(ctx.db,"prospects",id);
  if((await tx.get(ref)).exists()===potential)return;
  if(potential)tx.set(ref,{by:ctx.uid,updated:serverTimestamp()});
  else tx.delete(ref);
}
async function saveClient(ctx,c,fields,potential,contactEdit){
  const {db,uid,data}=ctx;
  const email=fields.email.trim().toLowerCase();
  if(!fields.name.trim())throw Error("Enter a client name.");
  if(email&&!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email))throw Error("Enter a valid Google email or leave it blank.");
  if(email&&data.clients.some(x=>x.id!==c?.id&&x.email===email))throw Error("This email already has a profile.");
  const active=!!(email||c?.passwordUid)&&!!fields.active;
  if(c&&email!==c.email){
    const prompt=!email?"Revoke Google access for "+c.email+"?"+(c.username&&active?" Username access will remain enabled.":""):
      (c.email?"Replace "+c.email+" with ":"Add ")+email+"? "+(active?"This account will have access to the linked client records and message history.":"Portal access will remain disabled.");
    if(!confirm(prompt))throw Error("Email change cancelled.");
  }
  const ref=c?doc(db,"clients",c.id):doc(collection(db,"clients"));
  const entry={name:fields.name.trim(),contact:fields.contact.trim(),email,active,revision:(c?.revision||0)+1,updated:serverTimestamp(),by:uid};
  if(fields.photo)entry.photo=fields.photo;
  if(c?.passwordUid)Object.assign(entry,{username:c.username,passwordUid:c.passwordUid});
  await runTransaction(db,async tx=>{
    const current=(await tx.get(ref)).data();
    if(current?.revision!==c?.revision)throw Error("Profile changed. Reopen it before editing.");
    // Read before setPotential writes. Access-only changes never touch directory details.
    if(contactEdit){
      const details=doc(db,"clientContacts",ref.id);
      const saved=(await tx.get(details)).data();
      const {original,values}=contactEdit;
      if((saved||original)&&!saved?.updated?.isEqual(original?.updated))
        throw Error("Contact details changed. Reopen the profile before editing.");
      if(Object.keys(values).length)tx.set(details,{...values,updated:serverTimestamp(),by:uid});
      else tx.delete(details);
    }
    if(potential!==undefined)await setPotential(ctx,tx,ref.id,potential);
    if(!c||["name","contact","email","active","photo"].some(key=>entry[key]!==c[key]))tx.set(ref,entry);
    if(!c)tx.set(doc(db,"rooms",ref.id),{email,clientId:ref.id,active:true,by:uid,updated:serverTimestamp()});
    else if(c.email!==email)tx.update(doc(db,"rooms",ref.id),{email,by:uid,updated:serverTimestamp()});
  });
  ctx.showClient(ref.id);
}
function clientForm(ctx,c,focus="name",newPotential=false){
  const h=ctx.escapeText;
  const original=c?contactIndex(ctx.data).get(c.id):undefined;
  const wasPotential=!!c&&isProspect(ctx.data,c.id);
  const box=form(c?"Edit Client Profile":newPotential?"New Potential Client":"New Client",
    pictureFields+'<label>Company or Client Name<input name="name" required maxlength="150" value="'+h(c?.name)+'"></label>'+
    '<label>Contact Name<input name="contact" maxlength="150" value="'+h(c?.contact)+'"></label>'+
    contactFields(original,h)+'<h3>Portal Access</h3>'+
    '<label>Google Login Email (optional)<input name="email" type="email" maxlength="254" value="'+h(c?.email)+'"></label>'+
    '<div class="site-settings"><label><span>Potential Client<small>'+(c?"Move this profile between groups without changing portal access.":"List separately from existing clients.")+
    '</small></span><input type="checkbox" role="switch" name="potential" '+(wasPotential||newPotential?"checked":"")+'></label></div>'+
    '<label class="inline"><input type="checkbox" name="active" '+(c?.active?"checked":"")+'>Enable Portal Access</label>'+
    '<p>'+ (c?.username?"Username @"+h(c.username)+" is also assigned. Disabling access pauses both login methods.":"Leave the email blank to save a private profile. You can set a username and password from the saved profile.")+'</p>',
    fields=>{
      // Leave status alone if another admin changed it during an unrelated edit.
      const next=!!fields.potential;
      const values=contactValues(fields);
      const changed=JSON.stringify(values)!==JSON.stringify(contactValues(original||{}));
      return saveClient(ctx,c,{...fields,photo:picture()},next===wasPotential?undefined:next,changed?{original,values}:null);
    });
  const picture=bindPicture(box,c,h);
  const {email,active,potential}=box.querySelector("form").elements;
  if(!c)potential.onchange=()=>{if(potential.checked)active.checked=false;};
  active.disabled=!email.value&&!c?.username;
  email.oninput=()=>{
    const empty=!email.value.trim()&&!c?.username;
    if(empty)active.checked=false;
    else if(active.disabled)active.checked=c?.email?c.active:!potential.checked;
    active.disabled=empty;
  };
  box.querySelector(focus==="photo"?".picture-choose":'[name="'+focus+'"]').focus({preventScroll:focus!=="email"});
}
export function passwordDialog(ctx){
  const box=form("Change Password",
    '<label>Username<input name="username" readonly autocomplete="username" value="'+ctx.escapeText(ctx.client.username)+'"></label>'+
    '<label>Current Password<input type="password" name="currentPassword" autocomplete="current-password" required></label>'+
    '<label>New Password<input type="password" name="password" autocomplete="new-password" required minlength="12" maxlength="128" aria-describedby="password-help"></label>'+
    '<small id="password-help">Use 12 to 128 characters with no leading or trailing spaces.</small>'+
    '<label>Confirm New Password<input type="password" name="confirmPassword" autocomplete="new-password" required minlength="12" maxlength="128"></label>',
    async fields=>{
      const cancel=box.querySelector(".cancel");
      cancel.disabled=true;
      submit.textContent="Updating…";
      try{
        await changeOwnPassword(ctx,fields);
        if(box.open)ctx.toast("Password changed. Use your new password next time you sign in.");
      }finally{
        cancel.disabled=false;
        submit.textContent="Change Password";
      }
    });
  const submit=box.querySelector(".primary");
  submit.textContent="Change Password";
  box.oncancel=e=>{if(submit.disabled)e.preventDefault();};
  box.addEventListener("close",()=>box.querySelector("form").reset());
  box.querySelector("[name=currentPassword]").focus();
}

function credentialForm(ctx,c){
  const h=ctx.escapeText;
  const box=form(c.username?"Manage Client Login":"Set Client Login",
    '<p>Set a login for '+h(c.name)+'. Share it privately. Clients can change their password in Settings. You can reset it here, but saved passwords are never visible.</p>'+
    '<label>Username<input name="username" required minlength="3" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" value="'+h(c.username)+'"></label>'+
    '<label>New Password<input name="password" type="password" required minlength="12" maxlength="128" placeholder="At least 12 characters" autocomplete="new-password"></label>'+
    '<label>Confirm Password<input name="confirmPassword" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label>'+
    '<label class="inline"><input class="show-new" type="checkbox">Show Passwords</label>'+
    '<label class="inline"><input type="checkbox" name="active" '+(c.active||(!c.username&&!c.email)?"checked":"")+'>Enable Portal Access</label>'+
    (c.email?'<p>When enabled, '+h(c.email)+' can also sign in with Google.</p>':"")+
    (c.username?'<button type="button" class="link danger remove-login">Remove Username Login</button>':""),
    async fields=>{
      if(c.username&&!confirm("Replace this login? Previous username sessions will lose access."))throw Error("Login unchanged.");
      await changeCredentials(ctx,c,fields);
    });
  box.querySelector(".show-new").onchange=e=>{
    for(const field of box.querySelectorAll("[autocomplete=new-password]"))field.type=e.target.checked?"text":"password";
  };
  if(c.username)box.querySelector(".remove-login").onclick=async()=>{
    if(!confirm("Remove username access for "+c.name+"?"+(c.active&&c.email?" Google access will remain enabled.":"")))return;
    try{await changeCredentials(ctx,c,null);box.close();}
    catch(error){box.querySelector("[role=alert]").textContent=error.message;}
  };
}
function assetForm(ctx,c,site){
  const {data,db,uid,escapeText:h}=ctx;
  const id=site?.companyOwned?"company":c?.id||site?.clientId;
  const box=form(site?"Edit Site or Tool":"New Site or Tool",
    '<label>Owner<select name="clientId"><option value="">Unassigned</option><option value="company" '+(id==="company"?"selected":"")+'>VGDev LLC</option>'+
    data.clients.map(user=>'<option value="'+h(user.id)+'" '+(user.id===id?"selected":"")+'>'+h(user.name)+'</option>').join("")+'</select></label>'+
    '<label>Type<select name="kind"><option>Site</option><option '+(site?.kind==="Tool"?"selected":"")+'>Tool</option></select></label>'+
    '<label>Name<input name="label" maxlength="120" value="'+h(site?.label)+'" placeholder="Defaults to the domain"></label>'+
    '<label>HTTPS Address<input name="url" required maxlength="500" value="'+h(site?.url)+'" placeholder="example.com"></label>'+
    '<div class="site-settings">'+
    '<label><span>Active in Client Portal</span><input type="checkbox" role="switch" name="active" '+(site?.active!==false?"checked":"")+'></label>'+
    '<label><span>Site Portal<small id="portal-hint"></small></span>'+
    '<input type="checkbox" role="switch" name="sitePortal" aria-label="Site Portal" aria-describedby="portal-hint" '+(site?.sitePortal?"checked":"")+'></label>'+
    '</div>',async values=>{
      const raw=values.url.trim();
      const url=new URL(raw.includes("://")?raw:"https://"+raw);
      if(url.protocol!=="https:"||url.port||url.search||url.hash||url.username||url.password||!/^[a-z0-9.-]+[.][a-z]+$/.test(url.hostname))throw Error("Use a public HTTPS address.");
      if(data.sites.some(s=>s.id!==site?.id&&s.url===url.href))throw Error("Address already saved. Edit the existing entry in Sites.");
      const internal=values.clientId==="company";
      const entry={clientId:internal?"":values.clientId,...(internal?{companyOwned:true}:{}),
        kind:values.kind,label:values.label.trim()||url.host,url:url.href,active:!internal&&!!values.active,
        result:site?.url===url.href?site.result:"Checking…",by:uid,updated:serverTimestamp()};
      const linked=entry.kind==="Site"&&!!entry.clientId;
      const keep=linked&&site?.portalId&&entry.clientId===site.clientId&&entry.url===site.url;
      if(values.sitePortal&&!linked)throw Error("Choose a client and select Site to enable Site Portal.");
      if(site?.portalId&&!keep&&!confirm("Changing the client, site address or type disconnects the existing Site Portal. Its logins will stop working. Continue?"))throw Error("No changes saved.");
      if(keep||values.sitePortal){
        entry.sitePortal=!!values.sitePortal;
        entry.portalId=keep?site.portalId:crypto.randomUUID();
      }
      const fields=["clientId","companyOwned","kind","label","url","active","portalId","sitePortal"];
      if(site&&fields.every(k=>entry[k]===site[k]))return;
      if(site)await runTransaction(db,async tx=>{
        const ref=doc(db,"sites",site.id);
        const latest=(await tx.get(ref)).data();
        if(!latest||fields.some(k=>latest[k]!==site[k]))
          throw Error("Site changed. Reopen it before editing.");
        tx.set(ref,{...entry,result:latest.url===entry.url?latest.result:entry.result});
      });
      else await addDoc(collection(db,"sites"),entry);
    });
  const fields=box.querySelector("form").elements;
  let share=fields.active.checked;
  function update(){
    const internal=fields.clientId.value==="company";
    if(!fields.active.disabled)share=fields.active.checked;
    fields.active.disabled=internal;
    fields.active.checked=!internal&&share;
    const canLink=!internal&&fields.kind.value==="Site"&&!!fields.clientId.value;
    fields.sitePortal.disabled=!canLink;
    if(!canLink)fields.sitePortal.checked=false;
    box.querySelector("#portal-hint").textContent=internal?"VGDev LLC sites are visible only to admins. Health checks stay on.":
      fields.kind.value!=="Site"?"Available for websites only.":
      !canLink?"Assign a client to enable employee logins.":
      !fields.sitePortal.checked&&site?.portalId?"Pauses access and keeps existing logins.":
      fields.sitePortal.checked&&!fields.active.checked?"Activate this site to allow employee sign-in.":
      fields.sitePortal.checked&&!site?.portalId?"Save, then open Site Portal to connect the site.":
      "Let the client manage employee logins.";
  }
  box.onchange=update;
  update();
}
async function deleteClient({db,uid,showClient,toast},client){
  const record=[client.name,client.email,client.username&&"@"+client.username].filter(Boolean).join(" · ");
  if(!await confirmRemoval("client",record,
    "This removes the profile and its contact details, revokes portal access and closes the chat. Admins keep the chat history, invoices, proposals, sites and expenses. Internal work, notes, demo links and email history stay stored but disappear from the dashboard."))return;
  const profile=doc(db,"clients",client.id);
  const room=doc(db,"rooms",client.id);
  await runTransaction(db,async tx=>{
    const current=(await tx.get(profile)).data();
    if(!current||current.revision!==client.revision)throw Error("Profile changed. Reopen it before deleting.");
    if((await tx.get(room)).exists()){
      tx.update(room,{active:false,email:"",archivedName:current.name,by:uid,updated:serverTimestamp()});
    }
    if(current.username)tx.delete(doc(db,"loginKeys",current.username));
    tx.delete(doc(db,"clientContacts",client.id));
    tx.delete(doc(db,"prospects",client.id));
    tx.delete(profile);
  });
  showClient(null);
  toast("Client deleted and portal access revoked");
}
export async function clientAction(ctx,action,id){
  const {data,escapeText:h,edit,toast}=ctx;
  const c=data.clients.find(x=>x.id===id);
  if(action==="client-open")ctx.showClient(id);
  if(action==="client-new-potential")clientForm(ctx,null,"name",true);
  if(action==="client-delete"&&c)return deleteClient(ctx,c);
  if(action==="client-new"||action==="client-edit")clientForm(ctx,c);
  if(action==="client-add-email")clientForm(ctx,c,"email");
  if(action==="client-picture"&&c)clientForm(ctx,c,"photo");
  if(action==="client-credentials")credentialForm(ctx,c);
  if(action==="client-toggle"&&confirm((c.active?"Disable":"Enable")+" portal access for "+c.name+"?")){
    const controls=document.querySelectorAll(".profile button,.profile-pane button");
    controls.forEach(b=>b.disabled=true);
    try{await saveClient(ctx,c,{...c,active:!c.active});}
    finally{controls.forEach(b=>b.disabled=false);}
  }
  if(action==="client-link"){
    await navigator.clipboard.writeText(portalLink(c.id));
    toast("Portal link copied");
  }
  if(action==="client-invoice"||action==="client-offer")edit(null,action==="client-offer",c);
  if(action==="client-asset"||action==="asset-edit")assetForm(ctx,c,data.sites.find(s=>s.id===id));
  if(action==="client-assign"){
    const options=data.invoices.filter(i=>!i.clientId);
    if(!options.length)return toast("All existing invoices are already linked.");
    form("Link Invoice",'<label>Invoice<select name="invoice">'+options.map(x=>'<option value="'+h(x.id)+'">'+h(x.invoice.number+" · "+x.invoice.client+" · "+x.state)+'</option>').join("")+'</select></label>'+
      '<p>When portal access is enabled, the client can see issued and paid invoices, including billing details and signatures.</p>',async values=>{
        const invoice=options.find(i=>i.id===values.invoice);
        if(!confirm("Link "+invoice.invoice.number+" to "+c.name+"?"))throw Error("Link cancelled.");
        await ctx.changeInvoice(invoice.id,invoice.revision,{clientId:c.id});
      });
  }
}
