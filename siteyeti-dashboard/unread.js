import {collection,doc,limit,onSnapshot,orderBy,query,setDoc} from "firebase/firestore";

export function chatFolders({rooms,clients}){
  const current=new Set(clients.map(c=>c.id));
  const former=new Set(),archived=new Set();
  for(const room of rooms){
    if(current.has(room.id)||room.clientId&&room.clientId!==room.id)continue;
    former.add(room.id);
    if(room.archived===true)archived.add(room.id);
  }
  return {former,archived};
}

// Messages arrive newest first. Before the first read marker, an existing
// reply from this account establishes how far back to count.
export function unreadCount(messages,through,uid,clientView){
  let count=0;
  for(const m of messages){
    if(through&&m.updated<=through||!through&&m.by===uid)break;
    if(m.staff===clientView)count++;
  }
  return count;
}

function badge(el,count){
  if(!el)return;
  el.hidden=!count;
  el.textContent=count>99?"99+":count?String(count):"";
  el.setAttribute("aria-label",count+" unread message"+(count===1?"":"s"));
}

// One per-account cursor and one live tail per accessible room. Reuse the
// latest message for inbox previews across page changes and search filters.
export function trackUnread(db,uid,clientView,preview,toast,showSupport){
  const rooms=new Map();
  let pendingPaint=0,failed=false,archived=new Set();
  function paint(){
    if(pendingPaint)return;
    pendingPaint=requestAnimationFrame(()=>{
      pendingPaint=0;
      let total=0;
      for(const [id,state] of rooms)if(!archived.has(id))total+=state.count;
      badge(document.querySelector('nav [data-id="Messages"] .unread-count'),total);
      if(clientView)badge(document.querySelector(".portal-hero .unread-count"),total);
      else showSupport?.(rooms,failed);
      const profile=document.querySelector("[data-profile-chat]");
      if(profile)badge(profile,rooms.get(profile.dataset.profileChat)?.count||0);
      for(const card of document.querySelectorAll("[data-chat]")){
        const state=rooms.get(card.dataset.chat);
        if(!state)continue;
        badge(card.querySelector(".unread-count"),state.count);
        card.classList.toggle("has-unread",state.count>0);
        if(state.latest!==undefined)preview(card,state.latest);
      }
    });
  }
  function unavailable(){
    if(failed)return;
    failed=true;
    paint();
    toast("Couldn’t sync unread messages. Reload to retry.");
  }
  function listen(id){
    const ref=doc(db,"rooms",id,"reads",uid);
    const messages=collection(db,"rooms",id,"messages");
    const state={count:0,ref};
    rooms.set(id,state);
    function watch(size){
      state.stopMessages?.();
      state.stopMessages=onSnapshot(query(messages,orderBy("updated","desc"),limit(size)),snap=>{
        const tail=snap.docs.map(d=>d.data({serverTimestamps:"estimate"}));
        state.latest=tail[0]||null;
        state.count=unreadCount(tail,state.through,uid,clientView);
        const oldest=tail.at(-1);
        // Expand only when the read position is older than the loaded messages.
        if(tail.length===size&&state.count<100&&
          (state.through?oldest.updated>state.through:!tail.some(m=>m.by===uid))){
          watch(size*3);
          return;
        }
        paint();
      },unavailable);
    }
    state.stopRead=onSnapshot(ref,snap=>{
      state.through=snap.data()?.through;
      watch(12);
    },unavailable);
  }
  function sync(ids,excluded=new Set()){
    archived=excluded;
    const wanted=new Set(ids);
    for(const [id,state] of rooms){
      if(wanted.has(id))continue;
      state.stopRead();
      state.stopMessages?.();
      rooms.delete(id);
    }
    for(const id of wanted)if(!rooms.has(id))listen(id);
    paint();
  }
  function mark(id,through){
    const state=rooms.get(id);
    if(!state||!through||state.through>=through||state.writing>=through)return;
    state.writing=through;
    setDoc(state.ref,{through}).catch(()=>{
      if(rooms.has(id)&&!(state.through>=through))unavailable();
    }).finally(()=>{if(state.writing===through)state.writing=null;});
  }
  function close(){
    sync([]);
    cancelAnimationFrame(pendingPaint);
  }
  return {sync,paint,mark,close};
}

// A thread can be below the fold in a client profile, or in a background tab.
export function observeThread(thread,mark){
  let latest,visible=false;
  const read=()=>{
    if(visible&&thread.isConnected&&!document.hidden&&!document.querySelector("dialog[open],.document-editor"))mark(latest);
  };
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(entry.target!==thread.lastElementChild)continue;
      visible=entry.isIntersecting;
      read();
    }
  });
  document.addEventListener("visibilitychange",read);
  document.addEventListener("close",read,true);
  return {
    update(time){
      observer.disconnect();
      latest=time;
      visible=false;
      if(time&&thread.lastElementChild)observer.observe(thread.lastElementChild);
    },
    close(){
      observer.disconnect();
      document.removeEventListener("visibilitychange",read);
      document.removeEventListener("close",read,true);
    }
  };
}
