import {collection,onSnapshot,query,where} from "firebase/firestore";

const endpoint="https://us-central1-siteyeti-327f1.cloudfunctions.net/siteYetiFiles";
const pretty=ms=>new Date(ms).toLocaleString("en-US",{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"});
const size=n=>n>=1000000?(n/1000000).toFixed(1)+" MB":Math.ceil(n/1000)+" KB";
export const transferState=(r,now)=>r.requested?"Requested":r.expiresAt<=now?"Expired":"Available";

export function watchRequests(ctx,notify){
  const q=query(collection(ctx.db,"clientFiles"),where("requested","==",true));
  return onSnapshot(q,s=>notify(s.docs.map(d=>d.data())),()=>ctx.toast("Unable to sync file requests. Reopen Files to check."));
}

export function mountFiles(ctx,id,panel,admin){
  const {db,escapeText:h}=ctx;
  let rows=[],busy=false,alive=true,loaded=false,refresh;
  const controller=new AbortController();
  panel.innerHTML='<div class="panel file-intro"><div><h2>'+(admin?"Client Files":"Shared With You")+'</h2>'+
    '<p>'+(admin?"Share deliverables for 24 hours. Use a ZIP for a package of logos or source files.":"Download your files within 24 hours. You can request a new copy after they expire.")+'</p></div>'+
    (admin?'<button class="primary" data-file="add" disabled>+ Share Files</button><input type="file" multiple hidden>':"")+
    '</div><div role="status">Loading files…</div><div class="file-grid"></div>';
  const grid=panel.querySelector(".file-grid"),status=panel.querySelector("[role=status]"),input=panel.querySelector("input");
  const client=()=>ctx.data.clients.find(c=>c.id===id);
  function draw(){
    clearTimeout(refresh);
    if(!alive||!loaded)return;
    const now=Date.now(),next=rows.map(r=>r.expiresAt).filter(t=>t>now).sort((a,b)=>a-b)[0];
    if(next)refresh=setTimeout(draw,Math.min(86400000,next-now+100));
    grid.innerHTML=rows.map(r=>{
      const state=transferState(r,now),active=state==="Available";
      const action=(key,label,style="primary")=>'<button class="'+style+'" data-file="'+key+'" data-key="'+h(r.id)+'">'+label+'</button>';
      const controls=active?action("download","Download"):admin?(r.requested?action("resend","Send Again"):""):r.requested?"":action("request","Request Again");
      return '<article class="panel file-card"><div class="split"><b>'+h(r.name.split(".").pop().toUpperCase())+'</b>'+
        '<span class="tag '+state.toLowerCase()+'">'+state+'</span></div><h3>'+h(r.name)+'</h3><small>'+size(r.size)+' · Shared '+pretty(r.sharedAt)+'</small>'+
        '<p>'+(r.requested?"New copy requested "+pretty(r.requestedAt):(active?"Expires ":"Expired ")+pretty(r.expiresAt))+'</p>'+
        '<div class="tools">'+controls+(admin?action("withdraw","Remove","link danger"):"")+'</div></article>';
    }).join("")||'<div class="panel empty"><img src="assets/yeti-face.svg" alt=""><h3>No Files Yet</h3><p>'+
      (admin?"Shared files will appear in this client’s portal.":"Your siteYeti team will share deliverables here.")+'</p></div>';
    for(const b of panel.querySelectorAll("button"))b.disabled=busy;
  }
  async function send(action,record,file){
    if(EMULATOR_TEST||location.origin!=="https://siteyeti.dev"||db.app.options.projectId!=="siteyeti-327f1")
      throw Error("Transfers are available on the production portal only.");
    const token=await ctx.token();
    if(!alive||!client())throw Error("Reopen Files to continue.");
    const headers={Authorization:"Bearer "+token,"Content-Type":"application/octet-stream","X-Client":id,"X-Transfer":action};
    if(record)headers["X-File"]=record.id;
    if(file)headers["X-Filename"]=encodeURIComponent(file.name);
    const response=await fetch(endpoint,{method:"POST",headers,body:file,cache:"no-store",signal:controller.signal});
    if(!response.ok){
      const error=await response.json().catch(()=>null);
      throw Error(error?.message||"Transfer failed. Refresh Files and try again.");
    }
    if(action!=="download")return;
    const blob=await response.blob();
    if(!alive)return;
    if(blob.size!==record.size)throw Error("Incomplete download. Try again.");
    const a=document.createElement("a");
    a.download=record.name;
    a.href=URL.createObjectURL(blob);
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  async function run(fn){
    if(busy||!alive)return;
    busy=true;
    status.classList.remove("danger");
    draw();
    try{await fn();}
    catch(error){status.classList.add("danger");status.textContent=error.message;}
    finally{busy=false;draw();}
  }
  panel.onclick=e=>{
    const b=e.target.closest("[data-file]");
    if(!b||busy||!client())return;
    const action=b.dataset.file,r=rows.find(x=>x.id===b.dataset.key);
    if(action!=="add"&&!r)return;
    if(admin&&(action==="add"||action==="resend")){
      input.multiple=!r;
      input.value="";
      input.onchange=()=>{
        const files=[...input.files];
        if(!files.length)return;
        if(files.some(f=>!f.size||f.size>25000000)){status.textContent="Choose files between 1 byte and 25 MB each.";return;}
        const note=r?"Replace the expired copy of “"+r.name+"” with “"+files[0].name+"”":"Share "+files.length+" file"+(files.length===1?"":"s");
        if(!confirm(note+" with "+client().name+" for 24 hours?"+(!client().active?" Portal access is currently disabled.":"")))return;
        run(async()=>{
          for(const [i,file] of files.entries()){
            status.textContent="Sharing "+(i+1)+" of "+files.length+" · "+file.name;
            try{await send("upload",r,file);}
            catch(err){throw Error(i+" shared. Stopped at "+file.name+". "+err.message);}
          }
          status.textContent="Shared for 24 hours.";
        });
      };
      input.click();
      return;
    }
    if(action==="withdraw"&&!confirm("Remove “"+r.name+"” from this portal? Downloaded copies will remain with the client."))return;
    run(async()=>{
      status.textContent=action==="download"?"Preparing download…":"Updating…";
      await send(action,r);
      status.textContent=action==="request"?"Request sent to siteYeti.":action==="withdraw"?"File removed.":"Download started.";
    });
  };
  const stop=onSnapshot(query(collection(db,"clientFiles"),where("clientId","==",id)),snap=>{
    if(!alive)return;
    rows=snap.docs.map(d=>({...d.data(),id:d.id})).filter(r=>r.clientId===id&&r.status==="shared")
      .sort((a,b)=>Number(b.requested)-Number(a.requested)||b.sharedAt-a.sharedAt);
    if(!loaded)status.textContent="";
    loaded=true;draw();
  },()=>{
    loaded=false;
    grid.replaceChildren();
    status.textContent="Files are unavailable. Reopen this tab to retry.";
  });
  return {id,panel,stop(){alive=false;stop();controller.abort();clearTimeout(refresh);panel.onclick=null;}};
}
