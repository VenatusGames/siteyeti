import {doc,collection,getDoc,onSnapshot,runTransaction} from "firebase/firestore";
import {form} from "./clients.js";
import {demoAccess,readDemoKey} from "./demo-keys.js";

const catalogUrl="/demo/catalog.json";
const url=number=>location.origin+"/demo/#"+number;

async function catalog(signal) {
  const response=await fetch(catalogUrl,{cache:"no-store",signal});
  if (!response.ok) throw Error("The demo catalog hasn’t been published yet. Publish the demo branch first.");
  const items=await response.json();
  if (!Array.isArray(items)||items.some(d=>!/^\d{3,6}$/.test(d.number)||!/^[0-9a-f]{16}$/.test(d.version)))
    throw Error("Invalid demo catalog. Check the demo branch build.");
  return items;
}
async function adminCatalog(db,signal){
  const [entries,config]=await Promise.all([catalog(signal),getDoc(doc(db,"demoConfig","packer"))]);
  if(!config.exists())throw Error("The demo key is missing.");
  return Promise.all(entries.map(async d=>({...d,...await readDemoKey(config.data().privateKey,d)})));
}
export async function demoChoices(db,signal){
  return (await adminCatalog(db,signal)).map(({number,version,title})=>({number,version,title}));
}
export function mountDemos({db,escapeText:h,toast},panel,actions){
  let items=[],access=new Map(),loading=true,stop,dialog;
  const controller=new AbortController();
  const signal=controller.signal;
  actions.innerHTML='<button id="refresh-demos">Refresh</button><a href="/demo/" target="_blank" rel="noopener">Open Demo List</a>';
  const refresh=actions.querySelector("#refresh-demos");
  function draw(){
    const active=items.filter(d=>d.active).length;
    panel.innerHTML='<section class="panel"><div class="split"><h2>Website Demos</h2><span class="tag open">'+active+' active</span></div>'+
      '<p>Set a password to list a demo. Share its link and password separately.</p>'+
      (items.map(d=>'<div class="row demo-row" data-number="'+d.number+'"><div><strong>Demo #'+d.number+'</strong> <span class="tag '+(d.active?"paid":"")+'">'+(d.active?"Active":"Awaiting password")+'</span><small>'+h(d.title)+'</small></div>'+
        '<div class="tools">'+(d.active?'<button class="link" data-demo="copy">Copy Link</button><button data-demo="lock">Lock</button>':'')+
        '<button class="primary" data-demo="password">'+(d.active?"Change Password":"Set Password")+'</button></div></div>').join("")||
        '<p>No demos have been published yet.</p>')+'</section>'+
      '<section class="panel"><h2>Add a Demo</h2><p>Put your static site in a numbered folder such as <code>demos/003/</code> on the demo branch. Run <b>Prepare demo.cmd</b>, then commit and push the encrypted preview. Refresh this page to set its password.</p></section>';
  }
  function sync(){
    for(const d of items){
      const record=access.get(d.number);
      d.active=!!record?.active&&record.version===d.version;
    }
    draw();
  }
  async function load(){
    refresh.disabled=true;
    loading=true;
    panel.innerHTML="<p>Loading demos…</p>";
    try{
      const next=await adminCatalog(db,signal);
      if(signal.aborted)return;
      items=next;
      loading=false;
      if(!stop){
        stop=onSnapshot(collection(db,"demoAccess"),snap=>{
          access=new Map(snap.docs.map(d=>[d.id,d.data()]));
          if(!loading&&!signal.aborted)sync();
        },()=>{stop=null;panel.innerHTML="<p>Couldn’t load demo access. Refresh to try again.</p>";});
      }else sync();
    }catch(error){
      if(!signal.aborted)panel.innerHTML='<p class="danger">'+h(error.message)+'</p>';
    }finally{refresh.disabled=false;}
  }
  refresh.onclick=load;
  panel.onclick=async e=>{
    const button=e.target.closest("[data-demo]");
    if(!button)return;
    const d=items.find(item=>item.number===button.closest("[data-number]").dataset.number);
    if(!d)return;
    const action=button.dataset.demo;
    if(action==="copy"){
      try{await navigator.clipboard.writeText(url(d.number));toast("Demo link copied");}
      catch{window.prompt("Copy the demo link",url(d.number));}
      return;
    }
    const revision=access.get(d.number)?.revision||0;
    const lock=action==="lock";
    dialog=form((lock?"Lock":"Password for")+" Demo #"+d.number,
      '<p>'+h(d.title)+'</p>'+(lock?'<p>This hides the demo and blocks new sign-ins. Set a password to list it again.</p>':
      '<label>New Password<input type="password" required name="password" maxlength="128" autocomplete="new-password"></label>'+
      '<label>Confirm Password<input type="password" required name="confirm" maxlength="128" autocomplete="new-password"></label>'+
      '<small>Use a unique passphrase. Changes apply to new sign-ins. Previously opened copies stay accessible.</small>'),
      async fields=>{
        if(!lock&&fields.password!==fields.confirm)throw Error("Passwords do not match.");
        const values=lock?{active:false,wrapped:"",version:d.version}:await demoAccess(d,d.key,fields.password);
        const latest=await catalog(signal);
        if(!latest.some(item=>item.number===d.number&&item.version===d.version))throw Error("This demo changed. Refresh before saving.");
        await runTransaction(db,async tx=>{
          const ref=doc(db,"demoAccess",d.number);
          const saved=(await tx.get(ref)).data();
          if((saved?.revision||0)!==revision)throw Error("Another admin updated this demo. Reopen it to continue.");
          tx.set(ref,{...values,revision:revision+1});
        });
        toast(lock?"Demo locked":"Demo password saved");
      });
    dialog.querySelector(".primary").textContent=lock?"Lock Demo":"Save Password";
  };
  load();
  return ()=>{controller.abort();stop?.();dialog?.close();panel.onclick=null;items=[];};
}
