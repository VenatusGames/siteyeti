import {initializeApp} from "firebase/app";
import {initializeAuth,inMemoryPersistence,browserPopupRedirectResolver,GoogleAuthProvider,signInWithPopup,signOut} from "firebase/auth";
import {doc,collection,addDoc,getDocFromServer,runTransaction,serverTimestamp} from "firebase/firestore";
import logo from "./email-yeti.png";
import {sender,targets,defaults,personalize,validate,emailHTML,deliver} from "./mail-format.js";
import {emailClient,logEmail} from "./outreach.js";

const keys=["subject","heading","body","signature","cta","action"];
const address={to:"",name:"",company:""};
const copy=t=>Object.fromEntries(keys.map(key=>[key,t[key]]));
const fresh=()=>({...address,clientId:"",...copy(defaults[0]),template:"intro",revision:0,dirty:false});
let draft=fresh(),sending=false,mailAuth;
export function resetEmail(){
  draft=fresh();
  document.querySelector("#mailConfirm")?.remove();
}
export function recipientFromClient(c){
  Object.assign(draft,{clientId:c.id,to:c.email||"",name:c.contact||"",company:c.name});
}
function setupAuth(){
  if(!mailAuth)mailAuth=initializeAuth(initializeApp(window.siteYetiFirebase,"gmail-sender"),{
    persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver
  });
  return mailAuth;
}
async function authorizeAndSend(ctx,message,expected){
  if(EMULATOR_TEST)throw Error("Local test only. No email sent.");
  const auth=setupAuth();
  const provider=new GoogleAuthProvider();
  provider.addScope("https://www.googleapis.com/auth/gmail.send");
  provider.setCustomParameters({login_hint:sender,prompt:"select_account"});
  try{
    const result=await signInWithPopup(auth,provider);
    const google=result.user.providerData.find(p=>p.providerId==="google.com");
    if(!google || google.email!==sender || result.user.email!==sender || !result.user.emailVerified)
      throw Error("Select "+sender+" to send. Nothing was sent.");
    const token=GoogleAuthProvider.credentialFromResult(result)?.accessToken;
    await getDocFromServer(doc(ctx.db,"access/team"));
    if(draft!==expected)throw Error("Session changed. Nothing was sent.");
    return await deliver(message,logo,{email:google.email,verified:true,token});
  }finally{await signOut(auth).catch(()=>{});}
}

function chooseTemplate(t){
  Object.assign(draft,copy(t),{template:t.id,revision:t.revision||0,dirty:false});
}
function confirmEmail(ctx,form,message){
  const box=document.createElement("dialog");
  const h=ctx.escapeText;
  box.id="mailConfirm";
  const client=emailClient(ctx.data.clients,message.to,draft.clientId);
  box.setAttribute("aria-label","Review Email");
  box.innerHTML='<h2>Send This Email?</h2><p>From <b>'+sender+'</b></p><p>To <b>'+h(message.to)+'</b></p><p>'+h(message.subject)+'</p>'+
    '<p>'+(client?"Log subject and recipient in "+h(client.name)+"’s email history.":"No client linked. This email won’t appear in a profile.")+'</p>'+
    '<p>Choose '+sender+' in the Google window. Granting permission sends this message immediately.</p>'+
    '<footer><button class="cancel">Cancel</button><button class="primary">Authorize &amp; Send</button></footer>';
  box.onclose=()=>box.remove();
  box.querySelector(".cancel").onclick=()=>box.close();
  const current=draft;
  box.querySelector(".primary").onclick=async()=>{
    if(sending||current!==draft)return;
    sending=true;
    box.close();
    const status=form.querySelector(".mail-status");
    const fields=form.querySelector("fieldset");
    fields.disabled=true;
    status.textContent="Waiting for Google authorization…";
    try{
      const gmailId=await authorizeAndSend(ctx,message,current);
      // A history write can fail after Gmail has accepted the send. Never retry delivery.
      let historyFailed=false;
      if(client){
        try{await logEmail(ctx,client.id,message,gmailId);}
        catch{historyFailed=true;}
      }
      if(draft===current){
        Object.assign(draft,address,{clientId:""});
        for(const key of Object.keys(address))form.elements.namedItem(key).value="";
        form.querySelector(".address-book").value="";
        status.textContent=historyFailed?"Gmail accepted the email, but history wasn’t saved. Log it manually in the profile. Do not resend.":
          "Gmail accepted the email to "+message.to+". Check Sent in "+sender+".";
        ctx.toast(historyFailed?status.textContent:"Email sent to "+message.to);
      }
    }catch(error){
      let reason=error.message;
      if(error.code)reason="Google authorization did not finish ("+error.code+"). No email sent.";
      else if(error instanceof TypeError||error.name==="TimeoutError"||error instanceof SyntaxError)
        reason="No confirmation from Gmail. Check Sent before trying again.";
      status.textContent=reason;
      if(draft===current)ctx.toast(reason);
    }finally{
      sending=false;
      fields.disabled=false;
      const active=document.querySelector("#mailForm fieldset");
      if(active)active.disabled=false;
    }
  };
  document.body.append(box);
  box.showModal();
}
async function persistTemplate(ctx,mode){
  const old=ctx.data.emailTemplates.find(t=>t.id===draft.template);
  const fields=copy(draft);
  if(mode!=="delete" && (!fields.subject.trim()||!fields.heading.trim()||!fields.body.trim()||!fields.signature.trim()||(fields.action!=="none"&&!fields.cta.trim())))
    throw Error("Complete the email text first.");
  const title=mode==="delete"?old?.title:prompt("Shared template name",mode==="update"?old?.title:"")?.trim();
  if(!title)return;
  if(title.length>80)throw Error("Choose a shorter template name (80 characters or fewer).");
  const current=draft;
  const record={...fields,title,updated:serverTimestamp(),revision:mode==="copy"?1:draft.revision+1,by:ctx.uid};
  if(mode==="copy"){
    const ref=await addDoc(collection(ctx.db,"emailTemplates"),record);
    if(draft===current)chooseTemplate({...record,id:ref.id});
  }else{
    if(!old||!confirm((mode==="delete"?"Delete":"Update")+" “"+old.title+"” for the whole team?"))return;
    const ref=doc(ctx.db,"emailTemplates",old.id);
    const revision=draft.revision;
    await runTransaction(ctx.db,async tx=>{
      if((await tx.get(ref)).data()?.revision!==revision)throw Error("This template changed. Reload it or save a copy.");
      if(mode==="delete")tx.delete(ref);
      else tx.set(ref,record);
    });
    if(draft===current)chooseTemplate(mode==="delete"?defaults[0]:{...record,id:old.id});
  }
  ctx.toast(mode==="delete"?"Template deleted":"Team template saved");
}
function options(form,ctx){
  const selector=form.querySelector(".mail-template");
  const book=form.querySelector(".address-book");
  selector.replaceChildren();
  for(const [title,items] of [["Starter Templates",defaults],["Team Templates",ctx.data.emailTemplates]]){
    if(!items.length)continue;
    const group=document.createElement("optgroup");
    group.label=title;
    items.forEach(t=>group.append(new Option(t.title,t.id)));
    selector.append(group);
  }
  const custom=ctx.data.emailTemplates.some(t=>t.id===draft.template);
  if(!custom&&!defaults.some(t=>t.id===draft.template))selector.add(new Option("Unsaved copy",draft.template));
  selector.value=draft.template;
  form.querySelectorAll("[data-template]:not([data-template=copy])").forEach(b=>b.hidden=!custom);
  book.replaceChildren(new Option("Choose a Client…",""));
  ctx.data.clients.forEach(c=>book.add(new Option(c.name+(c.email?" · "+c.email:" · Enter recipient"),c.id)));
  book.value=draft.clientId||emailClient(ctx.data.clients,draft.to)?.id||"";
}
export function emailPage(ctx,content,actions){
  actions.innerHTML='<span class="tag open">From '+sender+'</span>';
  const mounted=content.querySelector("#mailForm");
  if(mounted){options(mounted,ctx);return;}
  content.innerHTML=`
    <div class="mail-grid">
      <form id="mailForm" class="panel">
        <fieldset>
          <div class="split"><h2>Compose</h2><button type="button" class="link" id="resetMail">Clear Draft</button></div>
          <label>Template<select class="mail-template"></select></label>
          <div class="tools template-tools">
            <button type="button" data-template="copy">Save as Template</button>
            <button type="button" data-template="update">Update</button>
            <button type="button" class="danger link" data-template="delete">Delete</button>
          </div>
          <label>To<input type="email" name="to" autocomplete="off" required maxlength="254" placeholder="recipient@example.com"></label>
          <select class="address-book" aria-label="Choose a Client"></select>
          <div class="mail-fields"><label>Contact Name<input name="name" maxlength="100" placeholder="Optional"></label>
          <label>Company<input name="company" maxlength="150" placeholder="Optional"></label></div>
          <label>Subject<input name="subject" required maxlength="180"></label>
          <label>Headline<input name="heading" required maxlength="150"></label>
          <label>Message<textarea name="body" rows="9" required maxlength="8000"></textarea></label>
          <small>Use {{name}} and {{company}} for personalization. Recipient fields stay out of saved templates.</small>
          <div class="mail-fields"><label>Button Destination<select name="action"></select></label>
          <label>Button Label<input name="cta" maxlength="55"></label></div>
          <label>Signature<textarea name="signature" rows="2" maxlength="250" required></textarea></label>
          <button type="submit" class="primary">Review &amp; Send</button>
        </fieldset>
        <p role="status" class="mail-status"></p>
      </form>
      <section class="mail-preview"><h2>Live Preview</h2><p></p><div class="mail-body"></div></section>
    </div>`;
  const form=content.querySelector("#mailForm");
  const field=k=>form.elements.namedItem(k);
  const selector=form.querySelector(".mail-template");
  const book=form.querySelector(".address-book");
  const status=form.querySelector(".mail-status");
  const fields=form.querySelector("fieldset");
  fields.disabled=sending;
  Object.entries(targets).forEach(([id,[,text]])=>field("action").add(new Option(text,id)));
  const preview=()=>{
    const m=personalize(draft);
    field("cta").disabled=!m.url;
    field("cta").required=!!m.url;
    content.querySelector(".mail-preview p").textContent=m.subject;
    const body=content.querySelector(".mail-body");
    body.innerHTML=emailHTML(m,logo);
    for(const link of body.querySelectorAll("a")){
      link.target="_blank";
      link.rel="noopener noreferrer";
    }
  };
  const load=()=>{
    options(form,ctx);
    for(const k of [...keys,...Object.keys(address)])field(k).value=draft[k];
    status.textContent="";
    preview();
  };
  load();
  selector.onchange=()=>{
    const t=[...defaults,...ctx.data.emailTemplates].find(t=>t.id===selector.value);
    if(!t || (draft.dirty&&!confirm("Replace your edited text with this template?")))return load();
    chooseTemplate(t);
    load();
  };
  book.onchange=()=>{
    const c=ctx.data.clients.find(c=>c.id===book.value);
    if(c)recipientFromClient(c);
    else Object.assign(draft,address,{clientId:""});
    load();
  };
  form.oninput=e=>{
    const key=e.target.name;
    if(!key)return;
    draft[key]=e.target.value;
    if(keys.includes(key))draft.dirty=true;
    if(key==="to"){
      const chosen=ctx.data.clients.find(c=>c.id===draft.clientId);
      const match=emailClient(ctx.data.clients,draft.to);
      if(!chosen||chosen.email||match){
        draft.clientId="";
        book.value=match?.id||"";
        draft.name=draft.company=field("name").value=field("company").value="";
      }
    }
    status.textContent="";
    preview();
  };
  form.querySelector("#resetMail").onclick=()=>{
    if(!confirm("Clear the recipient and reset the message to the starter template?"))return;
    draft=fresh();
    load();
  };
  for(const button of form.querySelectorAll("[data-template]"))button.onclick=async()=>{
    fields.disabled=true;
    try{await persistTemplate(ctx,button.dataset.template);load();}
    catch(error){status.textContent=error.message;}
    finally{fields.disabled=false;}
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const message=personalize(draft);
    try{validate(message);confirmEmail(ctx,form,message);}
    catch(error){status.textContent=error.message;}
  };
}
