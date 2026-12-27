import {collection,doc,getDocs,limit,onSnapshot,orderBy,query,setDoc,startAfter} from "firebase/firestore";
const pageSize=40;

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

// Empty rooms only need a live tail. Start the per-account cursor when
// the first message arrives, including if that happens in an open thread.
export function trackUnread(db,uid,clientView,preview,toast,showSupport){
  const rooms=new Map();
  const previews=new WeakMap();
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
        if(state.latest!==undefined&&previews.get(card)!==state.latest){
          previews.set(card,state.latest);
          preview(card,state.latest);
        }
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
    const state={count:0,ref,size:0,tail:[]};
    rooms.set(id,state);
    function recount(){
      if(!state.ready||state.loaded!==state.size)return;
      const {tail,through,size}=state;
      state.count=unreadCount(tail,through,uid,clientView);
      if(size&&tail.length===size&&state.count<100&&
        (through?tail.at(-1).updated>through:!tail.some(m=>m.by===uid))){
        watch(size===1?12:size*3);
      }
      paint();
    }
    function watch(size){
      state.stopMessages?.();
      state.size=size;
      state.stopMessages=onSnapshot(query(messages,orderBy("updated","desc"),limit(size)),snap=>{
        if(rooms.get(id)!==state||state.size!==size)return;
        state.loaded=size;
        state.docs=snap.docs;
        state.tail=snap.docs.map(d=>d.data({serverTimestamps:"estimate"}));
        state.latest=state.tail[0]||null;
        if(state.latest&&!state.stopRead)state.stopRead=watchRead();
        state.thread?.(snap.docs.slice(0,pageSize),pageSize);
        if(state.ready)recount();
        else if(!state.latest)paint();
      },()=>{
        if(rooms.get(id)!==state||state.size!==size)return;
        if(state.thread)state.error();else unavailable();
      });
    }
    state.attach=(receive,error)=>{
      state.thread=receive;
      state.error=error;
      if(state.size<pageSize)watch(pageSize);
      else if(state.loaded===state.size)receive(state.docs.slice(0,pageSize),pageSize);
      return ()=>{if(state.thread===receive)state.thread=state.error=null;};
    };
    const watchRead=()=>onSnapshot(ref,snap=>{
      if(rooms.get(id)!==state)return;
      state.ready=true;
      state.through=snap.data()?.through;
      if(state.seen){
        const seen=state.seen;
        state.seen=null;
        mark(id,seen);
      }
      recount();
    },()=>{if(rooms.get(id)===state)unavailable();});
    watch(1);
  }
  function sync(ids,excluded=new Set()){
    archived=excluded;
    const wanted=new Set(ids);
    for(const [id,state] of rooms){
      if(wanted.has(id))continue;
      state.stopRead?.();
      state.stopMessages?.();
      rooms.delete(id);
    }
    for(const id of wanted)if(!rooms.has(id))listen(id);
    paint();
  }
  function mark(id,through){
    const state=rooms.get(id);
    if(!state||!through||state.through>=through||state.writing>=through)return;
    if(!state.ready){
      if(!state.seen||through>state.seen)state.seen=through;
      return;
    }
    state.writing=through;
    setDoc(state.ref,{through}).catch(()=>{
      if(rooms.has(id)&&!(state.through>=through))unavailable();
    }).finally(()=>{if(state.writing===through)state.writing=null;});
  }
  function close(){
    sync([]);
    cancelAnimationFrame(pendingPaint);
  }
  function thread(id,receive,error){
    const state=rooms.get(id);
    if(state)return state.attach(receive,error);
    return onSnapshot(query(collection(db,"rooms",id,"messages"),orderBy("updated","desc"),limit(pageSize)),
      snap=>receive(snap.docs,pageSize),error);
  }
  return {sync,paint,mark,thread,close};
}

// Preserve the displayed prefix when new messages displace older ones.
// A gap after reconnection needs a fresh page to avoid silently skipping history.
export function historyWindow(previous,docs,size){
  const latest=[...docs].reverse();
  const offset=previous.findIndex(d=>d.id===latest[0]?.id);
  const retain=offset>=0&&docs.length===size;
  return {retain,messages:retain?previous.slice(0,offset).concat(latest):latest};
}

// Message records are immutable. Keep the live window and page back from
// a document cursor so the same timestamp on two messages is unambiguous.
export function mountHistory({reader,room,ref,thread,blocked,toast,bubble}){
  const visibility=observeThread(thread,through=>reader.mark(room,through));
  const more=document.createElement("button");
  more.className="link earlier-messages";
  more.textContent="Load Earlier Messages";
  let messages=[],hasMore=false,closed=false,version=0;
  const rendered=new Map();
  function draw(older=false){
    const top=thread.scrollTop,height=thread.scrollHeight;
    const pinned=height-top-thread.clientHeight<48;
    const ids=new Set(messages.map(d=>d.id));
    for(const [id,row] of rendered)if(!ids.has(id)){
      row.node.remove();
      rendered.delete(id);
    }
    if(!messages.length)thread.innerHTML="<p>No messages yet.</p>";
    else if(!rendered.size)thread.replaceChildren();
    if(hasMore&&!more.isConnected)thread.prepend(more);
    if(!hasMore)more.remove();
    let through,after=null;
    for(let i=messages.length-1;i>=0;i--){
      const d=messages[i];
      let row=rendered.get(d.id);
      // A pending server timestamp can change. Committed bubbles are immutable.
      if(!row||!row.updated){
        const m=d.data(),view=bubble(m);
        row?.node.remove();
        const template=document.createElement("template");
        template.innerHTML=view.html;
        row={node:template.content.firstElementChild,updated:m.updated,incoming:view.incoming};
        rendered.set(d.id,row);
      }
      if(row.incoming&&row.updated&&!through)through=row.updated;
      if(row.node.parentNode!==thread||row.node.nextSibling!==after)thread.insertBefore(row.node,after);
      after=row.node;
    }
    thread.scrollTop=older?top+thread.scrollHeight-height:pinned?thread.scrollHeight:top;
    visibility.update(through);
  }
  more.onclick=async()=>{
    if(more.disabled||!messages.length)return;
    const cursor=messages[0],generation=version;
    more.disabled=true;
    try{
      const page=await getDocs(query(ref,orderBy("updated","desc"),startAfter(cursor),limit(pageSize)));
      if(closed||version!==generation)return;
      messages=[...page.docs].reverse().concat(messages);
      hasMore=page.docs.length===pageSize;
      draw(true);
    }catch{if(!closed)toast("Couldn’t load earlier messages. Try again.");}
    finally{more.disabled=false;}
  };
  const detach=reader.thread(room,(docs,size)=>{
    const next=historyWindow(messages,docs,size);
    messages=next.messages;
    if(!next.retain){
      version++;
      hasMore=docs.length===size;
    }
    draw();
  },blocked);
  return ()=>{closed=true;visibility.close();detach();};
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
