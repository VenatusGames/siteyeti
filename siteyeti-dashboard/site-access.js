import {initializeApp,deleteApp} from "firebase/app";
import {initializeAuth,inMemoryPersistence,connectAuthEmulator,createUserWithEmailAndPassword,deleteUser} from "firebase/auth";
import {collection,doc,onSnapshot,runTransaction,serverTimestamp} from "firebase/firestore";
import {accountId} from "./site-portal.mjs";
import {confirmRemoval} from "./confirm-removal.js";

function refs(db,site){
  const root=doc(db,"sites",site.id,"portals",site.portalId);
  return {accounts:collection(root,"accounts"),keys:collection(root,"keys")};
}

async function changeLogin(db,site,email,password,previous){
  const {accounts,keys}=refs(db,site);
  const id=await accountId(email);
  const account=doc(accounts,id),lookup=doc(keys,id);
  const key=crypto.randomUUID();
  let app,created,saved=false;
  try{
    if(password){
      // A new identity on every reset invalidates old sessions at the next check.
      app=initializeApp(db.app.options,"staff-"+key);
      const auth=initializeAuth(app,{persistence:inMemoryPersistence});
      if(EMULATOR_TEST)connectAuthEmulator(auth,"http://127.0.0.1:9099",{disableWarnings:true});
      created=(await createUserWithEmailAndPassword(auth,key+"@"+site.portalId+".staff.siteyeti.invalid",password)).user;
    }
    await runTransaction(db,async tx=>{
      const current=(await tx.get(account)).data();
      if(current&&!previous)throw Error("This email already has access. Use Reset password instead.");
      if(previous&&previous.uid!==current?.uid)throw Error("This login changed. Reopen it before editing.");
      if(created){
        tx.set(account,{email,key,uid:created.uid,updated:serverTimestamp()});
        tx.set(lookup,{key});
      }else{
        tx.delete(account);
        tx.delete(lookup);
      }
    });
    saved=true;
  }catch(error){
    if(error.code?.startsWith("auth/"))throw Error("Couldn’t create the login. Check your connection and password, then try again.");
    if(error.code==="permission-denied")throw Error("Site Portal access changed. Reopen this site to continue.");
    throw error;
  }finally{
    if(created&&!saved)await deleteUser(created).catch(()=>{});
    if(app)await deleteApp(app);
  }
}

export function openSiteAccess(ctx,site,clientView){
  if(!site?.sitePortal||!site.portalId)return;
  const {db,escapeText:h,toast}=ctx;
  const box=document.createElement("dialog");
  box.className="product-dialog site-access";
  box.setAttribute("aria-labelledby","site-access-title");
  const code=[db.app.options.projectId,site.id,site.portalId,db.app.options.apiKey].join(":");
  const controls=clientView?"":`<details class="portal-setup"><summary>Connect this site</summary>
    <p>Install the connector on this site’s server and use this site’s connection code. Turning on Site Portal alone won’t change the site’s login.</p>
    <label>Connection code<input readonly value="${h(code)}"></label>
    <div class="tools"><button type="button" class="copy">Copy code</button>
      <a href="site-portal.mjs" download>Download connector</a></div>
    <p>Call signIn(email, password) at login and verify(token) before each protected request.</p>
    <a href="site-portal.md" download>Download integration guide</a></details>`;
  box.innerHTML=`<div class="split"><h2 id="site-access-title">Site Portal</h2><button class="link done">Done</button></div>
    <strong class="portal-site">${h(site.label)}</strong>
    <p>These logins give people access to this website’s portal only. They can’t access your siteYeti dashboard.</p>${controls}
    <section class="portal-directory"><div class="split"><h3>People with access</h3><button class="primary add" disabled>+ Add login</button></div>
      <div class="people" aria-live="polite"><p>Loading logins…</p></div></section>
    <form hidden autocomplete="off">
      <h3></h3>
      <label>Work email<input type="email" name="email" maxlength="254" required autocomplete="off" placeholder="name@example.com"></label>
      <label>New password<input name="password" type="password" required minlength="15" maxlength="256" autocomplete="new-password"></label>
      <small>Use at least 15 characters. Share the login privately. No email will be sent.</small>
      <label>Confirm password<input name="repeat" type="password" required autocomplete="new-password"></label>
      <footer><button type="button" class="cancel">Cancel</button><button class="primary save">Create login</button></footer>
    </form><p role="alert" class="danger"></p>`;
  const $=s=>box.querySelector(s);
  const form=$("form"),directory=$(".portal-directory"),error=$("[role=alert]");
  let people=[],previous,busy=false,available=false;
  function setBusy(value){
    busy=value;
    box.querySelectorAll("button").forEach(button=>button.disabled=value);
    $(".add").disabled=busy||!available;
  }
  function list(){
    form.reset();
    form.hidden=true;
    directory.hidden=false;
    error.textContent="";
    previous=null;
    $(".add").focus();
  }
  function edit(person){
    previous=person;
    form.reset();
    form.hidden=false;
    directory.hidden=true;
    error.textContent="";
    const fields=form.elements;
    fields.email.value=person?.email||"";
    fields.email.readOnly=!!person;
    $("form h3").textContent=person?"Reset password":"Add a login";
    $(".save").textContent=person?"Reset password":"Create login";
    (person?fields.password:fields.email).focus();
  }
  $(".done").onclick=()=>box.close();
  $(".cancel").onclick=list;
  $(".add").onclick=()=>edit(null);
  if(!clientView)$(".copy").onclick=async()=>{
    try{await navigator.clipboard.writeText(code);$(".copy").textContent="Copied";}
    catch{$(".portal-setup input").select();error.textContent="Copy the selected code.";}
  };
  box.oncancel=e=>{if(busy)e.preventDefault();else if(!form.hidden){e.preventDefault();list();}};
  form.onsubmit=async e=>{
    e.preventDefault();
    if(busy)return;
    const fields=form.elements,email=fields.email.value.trim().toLowerCase(),password=fields.password.value;
    if(!/^[^ @/]+@[^ @/]+[.][^ @/]+$/.test(email))return error.textContent="Enter a valid email.";
    if(!previous&&people.some(p=>p.email===email))return error.textContent="Already added. Use Reset password instead.";
    if(password.length<15||password.trim()!==password)return error.textContent="Use at least 15 characters without spaces at either end.";
    if(password!==fields.repeat.value)return error.textContent="The passwords don’t match.";
    setBusy(true);
    try{
      await changeLogin(db,site,email,password,previous);
      toast(previous?"Password reset":"Site login created");
      list();
    }catch(err){error.textContent=err.message;}
    finally{setBusy(false);}
  };
  $(".people").onclick=async e=>{
    const button=e.target.closest("button");
    if(!button||busy)return;
    const person=people[Number(button.dataset.index)];
    if(button.classList.contains("reset"))return edit(person);
    if(!await confirmRemoval("login",person.email,"This revokes access to "+site.label+" only."))return;
    setBusy(true);
    try{await changeLogin(db,site,person.email,null,person);toast("Site login revoked");}
    catch(err){error.textContent=err.message;}
    finally{setBusy(false);}
  };
  document.body.append(box);
  box.showModal();
  const stop=onSnapshot(refs(db,site).accounts,snap=>{
    available=true;
    people=snap.docs.map(d=>d.data()).sort((a,b)=>a.email.localeCompare(b.email));
    $(".add").disabled=busy;
    $(".people").innerHTML=people.map((p,i)=>`<div class="row"><strong>${h(p.email)}</strong><div class="tools">
      <button data-index="${i}" class="link reset">Reset password</button>
      <button data-index="${i}" class="link danger">Revoke</button></div></div>`).join("")||
      "<p>No logins yet. Add someone to give them access.</p>";
  },()=>{
    available=false;
    form.reset();form.hidden=true;directory.hidden=false;
    $(".add").disabled=true;
    $(".people").textContent="";
    error.textContent="Access unavailable. Check that the site, client and Site Portal are enabled.";
  });
  box.onclose=()=>{stop();form.reset();box.remove();};
}
