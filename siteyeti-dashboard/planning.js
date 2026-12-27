import {collection,doc,onSnapshot,runTransaction,serverTimestamp,query,where,orderBy,limit} from "firebase/firestore";
import {form} from "./clients.js";

export function filterNotes(notes,search){
  const terms=search.toLowerCase().trim().split(/\s+/);
  return notes.filter(note=>{
    const text=[note.title,note.body,note.editor].join(" ").toLowerCase();
    return terms.every(term=>text.includes(term));
  }).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updated?.toMillis()-a.updated?.toMillis());
}

// Keep the editor's original revision even when a live update replaces its card.
async function writeNote({db,uid,editor,notes},original,values){
  const ref=original?doc(notes,original.id):doc(notes);
  const author=editor();
  await runTransaction(db,async tx=>{
    if(original&&(await tx.get(ref)).data()?.revision!==original.revision)
      throw Error("This note changed or was deleted. Copy your edits, then reopen the latest version.");
    if(!values){tx.delete(ref);return;}
    tx.set(ref,{...values,by:uid,editor:author,updated:serverTimestamp(),revision:(original?.revision||0)+1});
  });
}

function editNote(ctx,note){
  const h=ctx.escapeText;
  const client=ctx.client;
  const box=form(client?(note?"Edit Client Note":"Add Client Note"):(note?"Edit Note":"New Note"),
    (client?'<p><strong>'+h(client.name)+'</strong> · Admins only</p>':"")+
    '<label>Title'+(client?" (optional)":"")+'<input name="title" '+(client?"":"required")+' maxlength="120" placeholder="'+(client?"e.g. Launch preferences":"What are we planning?")+'" value="'+h(note?.title)+'"></label>'+
    '<label>Note<textarea name="body" required maxlength="20000" rows="'+(client?6:10)+'" placeholder="'+(client?"Share context, decisions or follow-ups with the team…":"Add ideas, decisions or next steps…")+'">'+h(note?.body)+'</textarea></label>'+
    '<label class="inline"><input type="checkbox" name="pinned" '+(note?.pinned?"checked":"")+'>Pin to top for everyone</label>'+
    '<small>Shared with all siteYeti admins.</small>',async values=>{
      const title=values.title.trim(),body=values.body.trim();
      if(!body||(!client&&!title))throw Error(client?"Enter a note.":"Enter a title and a note.");
      const pinned=!!values.pinned;
      if(note&&title===note.title&&body===note.body&&pinned===note.pinned)return ctx.toast("No changes");
      await writeNote(ctx,note,{title,body,pinned});
      ctx.toast("Note saved");
    });
  box.classList.add("planning-dialog");
  if(!note)return;
  const remove=document.createElement("button");
  remove.type="button";
  remove.className="link danger";
  remove.textContent="Delete";
  box.querySelector("footer").prepend(remove);
  remove.onclick=async()=>{
    if(!confirm(client?'Delete this note about '+client.name+' for all admins?':'Delete “'+note.title+'” for all admins?'))return;
    const save=box.querySelector(".primary");
    remove.disabled=save.disabled=true;
    try{
      await writeNote(ctx,note,null);
      box.close();
      ctx.toast("Note deleted");
    }catch(error){box.querySelector("[role=alert]").textContent=error.message;}
    finally{remove.disabled=save.disabled=false;}
  };
}

export function planningPreview(pinned,recent){
  const unique=new Map([...recent,...pinned].map(note=>[note.id,note]));
  return filterNotes([...unique.values()],"").slice(0,3);
}

export function mountPlanningWidget(ctx,panel){
  const {db,escapeText:h,btn}=ctx;
  const notes=collection(db,"planning");
  panel.innerHTML='<div class="split"><h2>Planning Notes</h2><div class="tools">'+
    btn("View All","nav","Planning","link")+'<button id="note-new" disabled>+ New Note</button></div></div>'+
    '<div class="planning-preview">Loading notes…</div>';
  const create=panel.querySelector("#note-new"),grid=panel.querySelector(".planning-preview");
  const editor={...ctx,notes};
  create.onclick=()=>editNote(editor,null);
  let pinned,recent,failed=false;
  function draw(){
    if(failed||!pinned||!recent)return;
    create.disabled=false;
    const preview=planningPreview(pinned,recent);
    grid.innerHTML=preview.map(note=>'<button class="planning-entry" data-note="'+h(note.id)+'" title="'+h(note.title+" · "+note.editor)+'">'+
      '<span class="split"><strong>'+h(note.title)+'</strong>'+(note.pinned?'<span class="tag">Pinned</span>':"")+'</span>'+
      '<span class="note-body">'+h(note.body.slice(0,160))+'</span></button>').join("")||
      '<p>Share plans and follow-ups with the admin team. Pinned notes appear first.</p>';
    grid.onclick=e=>{
      const card=e.target.closest("[data-note]");
      if(card)editNote(editor,preview.find(n=>n.id===card.dataset.note));
    };
  }
  // Include older pinned notes without loading the entire planning history
  // or requiring a composite index for the overview.
  const watch=(key,ref,assign)=>ctx.watchPlanning(key,ref,snapshot=>{
    assign(snapshot.docs.map(d=>({...d.data(),id:d.id})));
    draw();
  },()=>{
    failed=true;
    create.disabled=true;
    grid.textContent="Couldn’t load the preview. Select View all to open Planning.";
  });
  const stopPins=watch("pins",query(notes,where("pinned","==",true)),rows=>{pinned=rows;});
  const stopRecent=watch("recent",query(notes,orderBy("updated","desc"),limit(3)),rows=>{recent=rows;});
  return ()=>{stopPins();stopRecent();};
}

export function mountPlanning(ctx,container,actions){
  actions.innerHTML=ctx.btn("Back to Overview","nav","Overview")+'<button class="primary" id="note-new" disabled>+ New Note</button>';
  container.innerHTML='<div class="split planning-tools"><div><h2>Team Notes</h2><p>Shared with siteYeti admins only</p></div>'+
    '<input type="search" id="note-search" aria-label="Search planning notes" placeholder="Search notes or editors…"></div>'+
    '<div class="note-grid">Loading notes…</div>';
  return watchNotes({...ctx,notes:collection(ctx.db,"planning")},container,actions.querySelector("#note-new"));
}

export function mountClientNotes(ctx,client,container){
  container.innerHTML='<div class="split"><div class="tools"><h2>Client Notes</h2><span class="tag">Admins only</span></div>'+
    '<button class="primary" id="note-new" disabled>+ Add Note</button></div>'+
    '<input hidden type="search" id="note-search" aria-label="Search client notes" placeholder="Search notes or editors…">'+
    '<div class="note-grid">Loading notes…</div>';
  const notes=collection(ctx.db,"clients",client.id,"notes");
  return watchNotes({...ctx,client,notes},container,container.querySelector("#note-new"));
}

function watchNotes(ctx,container,create){
  const {escapeText:h,client}=ctx;
  create.onclick=()=>editNote(ctx,null);
  const grid=container.querySelector(".note-grid");
  const search=container.querySelector("#note-search");
  let notes=[];
  function draw(){
    if(client)search.hidden=notes.length<2&&!search.value;
    const matches=filterNotes(notes,search.value);
    if(client&&!matches.length){
      grid.innerHTML='<p>'+(notes.length?"No matching notes.":"Share client preferences, decisions and follow-ups with the team.")+'</p>';
      return;
    }
    grid.innerHTML=matches.map(note=>{
      const date=note.updated?.toDate().toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"});
      return '<button class="panel note-card" data-note="'+h(note.id)+'">'+
        '<span class="split">'+(note.pinned?'<span class="tag">Pinned</span>':'<span class="note-label">Note</span>')+
        '<span class="note-edit">Edit '+ctx.arrowOut+'</span></span>'+
        (note.title?'<strong>'+h(note.title)+'</strong>':"")+'<span class="note-body">'+h(note.body)+'</span>'+
        '<span class="note-credit"><b>'+(client&&note.revision>1?"Edited by ":"")+h(note.editor)+'</b><small>'+(date||"Saving…")+'</small></span></button>';
    }).join("")||'<div class="panel empty">'+(notes.length?'<h3>No Matching Notes</h3><p>Try a different title, phrase or editor.</p>':
      '<img src="assets/yeti-face.svg" alt=""><h3>No Team Notes Yet</h3><p>Create a note to share plans and ideas with the team.</p>')+'</div>';
  }
  grid.onclick=e=>{
    const card=e.target.closest("[data-note]");
    if(card)editNote(ctx,notes.find(n=>n.id===card.dataset.note));
  };
  search.oninput=draw;
  const listen=client?onSnapshot:ctx.watchPlanning.bind(null,"planning");
  return listen(ctx.notes,snapshot=>{
    notes=snapshot.docs.map(d=>({...d.data(),id:d.id}));
    create.disabled=false;
    draw();
  },()=>{
    create.disabled=search.disabled=true;
    grid.textContent="Unable to load notes. Reopen "+(client?"the client profile":"Planning")+" to retry.";
  });
}
