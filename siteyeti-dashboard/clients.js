import {doc,collection,query,where,onSnapshot,getDocs,runTransaction,addDoc,setDoc,serverTimestamp} from "firebase/firestore";
import {amounts} from "./amounts.js";
import {payable} from "./functions/billing-core.js";
import {changeCredentials} from "./credentials.js";
import {proposalBadges} from "./proposals.js";
import {signedCards} from "./signed-contracts.js";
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
    render();
  });
  const streams={
    billPlans:[],
    autopayRequests:[],
    invoices:[where("state","in",["open","paid"])],
    sites:[where("active","==",true)],
    proposals:[where("active","==",true),where("state","in",["sent","accepted","declined","converted"])]
  };
  for(const [key,filters] of Object.entries(streams)){
    listen(query(collection(db,key),where("clientId","==",id),...filters),snap=>{
      data[key]=snap.docs.map(d=>{
        const row={...d.data(),id:d.id};
        if(key==="invoices"){
          row.invoice=JSON.parse(row.snapshot);
          row.amount=amounts(row.invoice).total;
        }
        return row;
      }).sort((a,b)=>b.updated?.toMillis()-a.updated?.toMillis());
      render();
    });
  }
}
function identity(c,h,editable=false){
  const avatar=clientAvatar(c,h);
  const picture=editable?`<button type="button" class="edit-picture" data-action="client-picture" data-id="${h(c.id)}" aria-label="Edit profile picture" title="Edit profile picture">
    ${avatar}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/></svg></button>`:avatar;
  return '<div class="identity">'+picture+'<div><h2>'+h(c.name)+'</h2>'+
    (c.contact?'<p>'+h(c.contact)+'</p>':'')+'<small>'+h([c.email,c.username&&"@"+c.username].filter(Boolean).join(" · ")||"No login assigned")+'</small></div></div>';
}
function access(c){
  return '<span class="tag '+(c.active?"paid":"")+'">'+(c.active?"Portal enabled":"Portal disabled")+'</span>';
}
export function directory({data,escapeText:h,btn}){
  const cards=[...data.clients].sort((a,b)=>a.name.localeCompare(b.name)).map(c=>{
    const active=data.sites.filter(s=>s.clientId===c.id&&s.active).length;
    const bills=data.invoices.filter(x=>x.clientId===c.id&&payable(x)).length;
    return '<article class="panel profile-card" data-record="'+h(c.id)+'">'+identity(c,h)+'<div class="counts"><span><b>'+active+'</b> Active sites & tools</span><span><b>'+bills+'</b> Unpaid</span></div>'+
      '<div class="split">'+access(c)+btn("View profile","client-open",c.id)+'</div></article>';
  }).join("");
  const old=[...new Set(data.invoices.filter(i=>!i.clientId).map(i=>i.invoice.client.trim()).filter(Boolean))];
  return (cards?'<div class="profiles">'+cards+'</div>':'<div class="panel empty"><img src="assets/yeti-face.svg" alt=""><h2>Create your first client</h2><p>Manage portal access, projects, invoices and messages in one profile.</p></div>')+
    (old.length?'<div class="panel"><h2>Unlinked invoice names</h2><p>Use Link invoice in a profile to assign previous work.</p>'+old.map(h).join(" · ")+'</div>':"");
}

export function profile(ctx,c){
  const {data,escapeText:h,btn,invoiceList}=ctx;
  const linked=list=>list.filter(r=>r.clientId===c.id);
  const bills=linked(data.invoices);
  const projects=linked(data.sites);
  const proposals=linked(data.proposals);
  const old=data.rooms.filter(r=>!r.clientId&&r.email===c.email);
  const actions='<div class="tools">'+btn("Edit profile","client-edit",c.id)+btn("Billing","billing-client",c.id)+btn("View expenses","expense-client",c.id)+
    (c.email?btn("Email client","email-client",c.id):btn("Add login email","client-add-email",c.id))+
    btn(c.username?"Manage username":"Set username & password","client-credentials",c.id,c.username?"":"primary")+
    (c.active?btn("Copy portal link","client-link",c.id):"")+
    (c.email||c.username?btn(c.active?"Disable access":"Enable access","client-toggle",c.id,"link"):"")+
    btn("Delete client","client-delete",c.id,"link danger")+'</div>';
  const head=(label,controls="")=>'<div class="split"><h2>'+label+'</h2><div class="tools">'+controls+'</div></div>';
  return '<section class="panel profile"><div class="split">'+identity(c,h,true)+access(c)+'</div>'+actions+'</section>'+
    ctx.billingSummary(ctx,c.id,false)+
    '<section class="panel client-work" aria-label="Services, purchases and responsibilities"></section>'+
    '<section class="panel client-notes" aria-label="Client notes"></section>'+
    '<section class="panel">'+head("Sites & tools",btn("+ Add site or tool","client-asset",c.id))+
    (projects.map(s=>'<div class="row"><div><a class="out-link" target="_blank" rel="noopener noreferrer" href="'+h(s.url)+'"><span>'+h(s.label)+'</span>'+ctx.arrowOut+'</a><small>'+h(s.kind)+' · '+h(new URL(s.url).host)+'</small></div><div class="tools"><span class="tag '+(s.active?"paid":"")+'">'+(s.active?"Active":"Inactive")+'</span>'+
    btn("Edit","asset-edit",s.id)+'</div></div>').join("")||'<p>No sites or tools yet.</p>')+'</section>'+
    '<section class="panel">'+head("Invoices",btn("Link invoice","client-assign",c.id)+btn("+ New invoice","client-invoice",c.id,"primary"))+
    (bills.length?invoiceList(bills):'<p>No invoices yet.</p>')+'</section>'+
    '<section class="panel">'+head("Proposals",btn("+ New proposal","client-offer",c.id))+
    (proposals.map(p=>'<div class="row"><strong>'+h(JSON.parse(p.snapshot).number)+'</strong><div class="tools">'+proposalBadges(p)+
      btn("Open","proposal-open",p.id)+'</div></div>').join("")||'<p>No proposals yet.</p>')+'</section>'+
    '<section class="panel">'+head("Signed contracts")+signedCards(ctx,c.id)+'</section>'+
    '<section class="panel">'+head("Correspondence")+
    (old.length?'<div class="tools">'+old.map(r=>btn("Earlier chat · "+r.email,"room",r.id,"link")).join("")+'</div>':"")+
    '<div class="thread" aria-live="polite"></div><form id="compose"><textarea placeholder="Write a message…" aria-label="Message" maxlength="4000" required rows="2"></textarea><button class="primary">Send</button></form></section>';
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
async function saveClient(ctx,c,fields){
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
    tx.set(ref,entry);
    if(!c)tx.set(doc(db,"rooms",ref.id),{email,clientId:ref.id,active:true,by:uid,updated:serverTimestamp()});
    else if(c.email!==email)tx.update(doc(db,"rooms",ref.id),{email,by:uid,updated:serverTimestamp()});
  });
  ctx.showClient(ref.id);
}
function clientForm(ctx,c,focus="name"){
  const h=ctx.escapeText;
  const box=form(c?"Edit client profile":"New client",
    pictureFields+'<label>Company or client name<input name="name" required maxlength="150" value="'+h(c?.name)+'"></label>'+
    '<label>Contact name<input name="contact" maxlength="150" value="'+h(c?.contact)+'"></label>'+
    '<label>Google login email (optional)<input name="email" type="email" maxlength="254" value="'+h(c?.email)+'"></label>'+
    '<label class="inline"><input type="checkbox" name="active" '+(c?.active?"checked":"")+'>Enable portal access</label>'+
    '<p>'+ (c?.username?"Username @"+h(c.username)+" is also assigned. Disabling access pauses both login methods.":"Leave the email blank to save a private profile. You can set a username and password from the saved profile.")+'</p>',
    fields=>saveClient(ctx,c,{...fields,photo:picture()}));
  const picture=bindPicture(box,c,h);
  const {email,active}=box.querySelector("form").elements;
  active.disabled=!email.value&&!c?.username;
  email.oninput=()=>{
    const empty=!email.value.trim()&&!c?.username;
    if(empty)active.checked=false;
    else if(active.disabled)active.checked=c?.email?c.active:true;
    active.disabled=empty;
  };
  box.querySelector(focus==="photo"?".picture-choose":'[name="'+focus+'"]').focus({preventScroll:true});
}
function credentialForm(ctx,c){
  const h=ctx.escapeText;
  const box=form(c.username?"Manage client login":"Set client login",
    '<p>Set a login for '+h(c.name)+'. Share the credentials privately. Passwords cannot be viewed after saving.</p>'+
    '<label>Username<input name="username" required minlength="3" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" value="'+h(c.username)+'"></label>'+
    '<label>New password<input name="password" type="password" required minlength="12" maxlength="128" placeholder="At least 12 characters" autocomplete="new-password"></label>'+
    '<label>Confirm password<input name="confirmPassword" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label>'+
    '<label class="inline"><input class="show-new" type="checkbox">Show passwords</label>'+
    '<label class="inline"><input type="checkbox" name="active" '+(c.active||(!c.username&&!c.email)?"checked":"")+'>Enable portal access</label>'+
    (c.email?'<p>When enabled, '+h(c.email)+' can also sign in with Google.</p>':"")+
    (c.username?'<button type="button" class="link danger remove-login">Remove username login</button>':""),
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
  const id=c?.id||site?.clientId;
  const box=form(site?"Edit site or tool":"New site or tool",
    '<label>Client<select name="clientId"><option value="">Unassigned</option>'+data.clients.map(user=>'<option value="'+h(user.id)+'" '+(user.id===id?"selected":"")+'>'+h(user.name)+'</option>').join("")+'</select></label>'+
    '<label>Type<select name="kind"><option>Site</option><option '+(site?.kind==="Tool"?"selected":"")+'>Tool</option></select></label>'+
    '<label>Name<input name="label" maxlength="120" value="'+h(site?.label)+'" placeholder="Defaults to the domain"></label>'+
    '<label>HTTPS address<input name="url" required maxlength="500" value="'+h(site?.url)+'" placeholder="example.com"></label>'+
    '<div class="site-settings">'+
    '<label><span>Active in Client Portal</span><input type="checkbox" role="switch" name="active" '+(site?.active!==false?"checked":"")+'></label>'+
    '<label><span>Site Portal<small id="portal-hint"></small></span>'+
    '<input type="checkbox" role="switch" name="sitePortal" aria-label="Site Portal" aria-describedby="portal-hint" '+(site?.sitePortal?"checked":"")+'></label>'+
    '</div>',async values=>{
      const raw=values.url.trim();
      const url=new URL(raw.includes("://")?raw:"https://"+raw);
      if(url.protocol!=="https:"||url.port||url.search||url.hash||url.username||url.password||!/^[a-z0-9.-]+[.][a-z]+$/.test(url.hostname))throw Error("Use a public HTTPS address.");
      if(data.sites.some(s=>s.id!==site?.id&&s.url===url.href))throw Error("Address already saved. Edit the existing entry in Sites.");
      const entry={clientId:values.clientId,kind:values.kind,label:values.label.trim()||url.host,url:url.href,active:!!values.active,
        result:site?.url===url.href?site.result:"Checking…",by:uid,updated:serverTimestamp()};
      const linked=entry.kind==="Site"&&!!entry.clientId;
      const keep=linked&&site?.portalId&&entry.clientId===site.clientId&&entry.url===site.url;
      if(values.sitePortal&&!linked)throw Error("Choose a client and select Site to enable Site Portal.");
      if(site?.portalId&&!keep&&!confirm("Changing the client, site address or type disconnects the existing Site Portal. Its logins will stop working. Continue?"))throw Error("No changes saved.");
      if(keep||values.sitePortal){
        entry.sitePortal=!!values.sitePortal;
        entry.portalId=keep?site.portalId:crypto.randomUUID();
      }
      if(site)await runTransaction(db,async tx=>{
        const ref=doc(db,"sites",site.id);
        const latest=(await tx.get(ref)).data();
        if(!latest||["clientId","kind","label","url","active","portalId","sitePortal"].some(k=>latest[k]!==site[k]))
          throw Error("Site changed. Reopen it before editing.");
        tx.set(ref,{...entry,result:latest.url===entry.url?latest.result:entry.result});
      });
      else await addDoc(collection(db,"sites"),entry);
    });
  const fields=box.querySelector("form").elements;
  function update(){
    const canLink=fields.kind.value==="Site"&&!!fields.clientId.value;
    fields.sitePortal.disabled=!canLink;
    if(!canLink)fields.sitePortal.checked=false;
    box.querySelector("#portal-hint").textContent=fields.kind.value!=="Site"?"Available for websites only.":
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
    "This removes the profile, revokes portal access and closes the chat. Admins keep the chat history, invoices, proposals, sites and expenses. Internal services, purchases, responsibilities and notes stay stored but disappear from the dashboard."))return;
  const profile=doc(db,"clients",client.id);
  const room=doc(db,"rooms",client.id);
  await runTransaction(db,async tx=>{
    const current=(await tx.get(profile)).data();
    if(!current||current.revision!==client.revision)throw Error("Profile changed. Reopen it before deleting.");
    if((await tx.get(room)).exists()){
      tx.update(room,{active:false,email:"",archivedName:current.name,by:uid,updated:serverTimestamp()});
    }
    if(current.username)tx.delete(doc(db,"loginKeys",current.username));
    tx.delete(profile);
  });
  showClient(null);
  toast("Client deleted and portal access revoked");
}
export async function clientAction(ctx,action,id){
  const {data,escapeText:h,edit,toast}=ctx;
  const c=data.clients.find(x=>x.id===id);
  if(action==="client-open")ctx.showClient(id);
  if(action==="client-delete"&&c)return deleteClient(ctx,c);
  if(action==="client-new"||action==="client-edit")clientForm(ctx,c);
  if(action==="client-add-email")clientForm(ctx,c,"email");
  if(action==="client-picture"&&c)clientForm(ctx,c,"photo");
  if(action==="client-credentials")credentialForm(ctx,c);
  if(action==="client-toggle"&&confirm((c.active?"Disable":"Enable")+" portal access for "+c.name+"?")){
    const controls=document.querySelectorAll(".profile button");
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
    form("Link invoice",'<label>Invoice<select name="invoice">'+options.map(x=>'<option value="'+h(x.id)+'">'+h(x.invoice.number+" · "+x.invoice.client+" · "+x.state)+'</option>').join("")+'</select></label>'+
      '<p>When portal access is enabled, the client can see issued and paid invoices, including billing details and signatures.</p>',async values=>{
        const invoice=options.find(i=>i.id===values.invoice);
        if(!confirm("Link "+invoice.invoice.number+" to "+c.name+"?"))throw Error("Link cancelled.");
        await ctx.changeInvoice(invoice.id,invoice.revision,{clientId:c.id});
      });
  }
}
