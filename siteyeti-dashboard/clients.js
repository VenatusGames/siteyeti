import {doc,collection,query,where,onSnapshot,getDocs,runTransaction,addDoc,setDoc,serverTimestamp} from "firebase/firestore";
import {amounts} from "./amounts.js";

const $=selector=>document.querySelector(selector);
const portalLink=id=>location.origin+location.pathname+"#client/"+id;

export async function ownProfile(db,email){
  const results=await getDocs(query(collection(db,"clients"),where("email","==",email),where("active","==",true)));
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
function initials(c){
  return c.name.split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase();
}
function identity(c,h){
  return '<div class="identity"><span class="avatar">'+h(initials(c))+'</span><div><h2>'+h(c.name)+'</h2>'+
    (c.contact?'<p>'+h(c.contact)+'</p>':'')+'<small>'+h(c.email||"No login email")+'</small></div></div>';
}
function access(c){
  return '<span class="tag '+(c.active?"paid":"")+'">'+(c.active?"Portal enabled":"Portal disabled")+'</span>';
}
export function directory({data,escapeText:h,btn}){
  const cards=[...data.clients].sort((a,b)=>a.name.localeCompare(b.name)).map(c=>{
    const active=data.sites.filter(s=>s.clientId===c.id&&s.active).length;
    const bills=data.invoices.filter(x=>x.clientId===c.id&&x.state==="open").length;
    return '<article class="panel profile-card">'+identity(c,h)+'<div class="counts"><span><b>'+active+'</b> Active sites & tools</span><span><b>'+bills+'</b> Unpaid</span></div>'+
      '<div class="split">'+access(c)+btn("View profile","client-open",c.id)+'</div></article>';
  }).join("");
  const old=[...new Set(data.invoices.filter(i=>!i.clientId).map(i=>i.invoice.client.trim()).filter(Boolean))];
  return (cards?'<div class="profiles">'+cards+'</div>':'<div class="panel empty"><img src="assets/yeti-face.svg" alt=""><h2>Create your first client</h2><p>Manage portal access, projects, invoices and messages in one profile.</p></div>')+
    (old.length?'<div class="panel"><h2>Unlinked invoice names</h2><p>Use Link invoice in a profile to assign previous work.</p>'+old.map(h).join(" · ")+'</div>':"");
}

export function profile(ctx,c,portal){
  const {data,escapeText:h,btn,invoiceList}=ctx;
  const linked=list=>list.filter(r=>r.clientId===c.id);
  const bills=linked(data.invoices);
  const projects=linked(data.sites);
  const proposals=linked(data.proposals);
  const old=data.rooms.filter(r=>!r.clientId&&r.email===c.email);
  const actions=portal?"":'<div class="tools">'+btn("Edit profile","client-edit",c.id)+
    (c.email?btn("Email client","email-client",c.id)+(c.active?btn("Copy portal link","client-link",c.id):"")+
      btn(c.active?"Disable access":"Enable access","client-toggle",c.id,"link"):btn("Add login email","client-add-email",c.id,"primary"))+'</div>';
  const head=(label,controls="")=>'<div class="split"><h2>'+label+'</h2>'+(portal?"":'<div class="tools">'+controls+'</div>')+'</div>';
  return '<section class="panel profile"><div class="split">'+identity(c,h)+(portal?"":access(c))+'</div>'+actions+'</section>'+
    '<section class="panel">'+head("Sites & tools",btn("+ Add site or tool","client-asset",c.id))+
    (projects.map(s=>'<div class="row"><div><a class="out-link" target="_blank" rel="noopener noreferrer" href="'+h(s.url)+'"><span>'+h(s.label)+'</span>'+ctx.arrowOut+'</a><small>'+h(s.kind)+' · '+h(new URL(s.url).host)+'</small></div><div class="tools"><span class="tag '+(s.active?"paid":"")+'">'+(s.active?"Active":"Inactive")+'</span>'+
    (portal?"":btn("Edit","asset-edit",s.id))+'</div></div>').join("")||'<p>No sites or tools yet.</p>')+'</section>'+
    '<section class="panel">'+head("Invoices",btn("Link invoice","client-assign",c.id)+btn("+ New invoice","client-invoice",c.id,"primary"))+
    (bills.length?invoiceList(bills):'<p>No invoices yet.</p>')+'</section>'+
    '<section class="panel">'+head("Proposals",btn("+ New proposal","client-offer",c.id))+
    (proposals.map(p=>'<div class="row"><strong>'+h(JSON.parse(p.snapshot).number)+'</strong><div class="tools"><span class="tag">'+h(p.state)+'</span>'+
      (portal?'<a class="out-link" href="#proposal/'+encodeURIComponent(p.id)+'">Review '+ctx.arrowOut+'</a>':btn("Open","proposal-open",p.id))+'</div></div>').join("")||'<p>No proposals yet.</p>')+'</section>'+
    '<section class="panel">'+head("Correspondence")+
    (!portal&&old.length?'<div class="tools">'+old.map(r=>btn("Earlier chat · "+r.email,"room",r.id,"link")).join("")+'</div>':"")+
    '<div class="thread" aria-live="polite"></div><form id="compose"><textarea placeholder="Write a message…" aria-label="Message" maxlength="4000" required rows="2"></textarea><button class="primary">Send</button></form></section>';
}

function form(title,html,save){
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
  const active=!!email&&!!fields.active;
  if(c&&email!==c.email){
    const prompt=!email?"Remove the login email and revoke portal access for "+c.email+"?":
      (c.email?"Replace "+c.email+" with ":"Add ")+email+"? "+(active?"This account will have access to the linked client records and message history.":"Portal access will remain disabled.");
    if(!confirm(prompt))throw Error("Email change cancelled.");
  }
  const ref=c?doc(db,"clients",c.id):doc(collection(db,"clients"));
  const entry={name:fields.name.trim(),contact:fields.contact.trim(),email,active,revision:(c?.revision||0)+1,updated:serverTimestamp(),by:uid};
  await runTransaction(db,async tx=>{
    const current=(await tx.get(ref)).data();
    if(current?.revision!==c?.revision)throw Error("Profile changed. Reopen it before editing.");
    tx.set(ref,entry);
    if(!c)tx.set(doc(db,"rooms",ref.id),{email,clientId:ref.id,active:true,by:uid,updated:serverTimestamp()});
    else if(c.email!==email)tx.update(doc(db,"rooms",ref.id),{email,by:uid,updated:serverTimestamp()});
  });
  ctx.showClient(ref.id);
}
function clientForm(ctx,c,focusEmail=false){
  const h=ctx.escapeText;
  const box=form(c?"Edit client profile":"New client",
    '<label>Company or client name<input name="name" required maxlength="150" value="'+h(c?.name)+'"></label>'+
    '<label>Contact name<input name="contact" maxlength="150" value="'+h(c?.contact)+'"></label>'+
    '<label>Google login email (optional)<input name="email" type="email" maxlength="254" value="'+h(c?.email)+'"></label>'+
    '<label class="inline"><input type="checkbox" name="active" '+(c?.active?"checked":"")+'>Enable portal access</label>'+
    '<p>Leave the email blank for a staff-only profile. Adding the first email enables access to issued invoices, active projects, shared proposals and messages. Clear the email to revoke access.</p>',
    fields=>saveClient(ctx,c,fields));
  const {email,active}=box.querySelector("form").elements;
  active.disabled=!email.value;
  email.oninput=()=>{
    const empty=!email.value.trim();
    if(empty)active.checked=false;
    else if(active.disabled)active.checked=c?.email?c.active:true;
    active.disabled=empty;
  };
  if(focusEmail)email.focus();
}
function assetForm(ctx,c,site){
  const {data,db,uid,escapeText:h}=ctx;
  const id=c?.id||site?.clientId;
  form(site?"Edit site or tool":"New site or tool",
    '<label>Client<select name="clientId"><option value="">Unassigned</option>'+data.clients.map(user=>'<option value="'+h(user.id)+'" '+(user.id===id?"selected":"")+'>'+h(user.name)+'</option>').join("")+'</select></label>'+
    '<label>Type<select name="kind"><option>Site</option><option '+(site?.kind==="Tool"?"selected":"")+'>Tool</option></select></label>'+
    '<label>Name<input name="label" maxlength="120" value="'+h(site?.label)+'" placeholder="Defaults to the domain"></label>'+
    '<label>HTTPS address<input name="url" required maxlength="500" value="'+h(site?.url)+'" placeholder="example.com"></label>'+
    '<label class="inline"><input type="checkbox" name="active" '+(site?.active!==false?"checked":"")+'>Active and visible in the client portal</label>'+
    '<p>Use the public address without passwords, tokens or query parameters.</p>',async values=>{
      const raw=values.url.trim();
      const url=new URL(raw.includes("://")?raw:"https://"+raw);
      if(url.protocol!=="https:"||url.port||url.search||url.hash||url.username||url.password||!/^[a-z0-9.-]+[.][a-z]+$/.test(url.hostname))throw Error("Use a public HTTPS address.");
      if(data.sites.some(s=>s.id!==site?.id&&s.url===url.href))throw Error("Address already saved. Edit the existing entry in Sites.");
      const entry={clientId:values.clientId,kind:values.kind,label:values.label.trim()||url.host,url:url.href,active:!!values.active,
        result:site?.url===url.href?site.result:"Checking…",by:uid,updated:serverTimestamp()};
      if(site)await setDoc(doc(db,"sites",site.id),entry);
      else await addDoc(collection(db,"sites"),entry);
    });
}
export async function clientAction(ctx,action,id){
  const {data,escapeText:h,edit,toast}=ctx;
  const c=data.clients.find(x=>x.id===id);
  if(action==="client-open")ctx.showClient(id);
  if(action==="client-new"||action==="client-edit")clientForm(ctx,c);
  if(action==="client-add-email")clientForm(ctx,c,true);
  if(action==="client-toggle"&&confirm((c.active?"Disable":"Enable")+" portal access for "+c.email+"?"))await saveClient(ctx,c,{...c,active:!c.active});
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
