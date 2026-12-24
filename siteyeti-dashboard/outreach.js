import {collection,doc,onSnapshot,setDoc,deleteDoc,serverTimestamp,query,orderBy,limit} from "firebase/firestore";
import {form} from "./clients.js";
import {demoChoices} from "./demos.js";
import {sender} from "./mail-format.js";

const stamp=ctx=>({by:ctx.uid,updated:serverTimestamp()});

// A typed address can match a single profile. Never guess from contact names.
export function emailClient(clients,to,selected){
  const address=to.trim().toLowerCase();
  if(!address)return null;
  const match=clients.filter(c=>c.email&&c.email.toLowerCase()===address);
  if(selected){
    const client=clients.find(c=>c.id===selected);
    if(client&&(match.includes(client)||(!client.email&&!match.length)))return client;
    return null;
  }
  return match.length===1?match[0]:null;
}

export async function logEmail(ctx,id,message,gmailId,sentAt){
  const gmail=gmailId!==null;
  if(gmail&&!/^[a-zA-Z0-9_-]{1,128}$/.test(gmailId||""))throw Error("Missing Gmail message ID.");
  const key=gmail?"gmail-"+gmailId:"manual-"+crypto.randomUUID();
  await setDoc(doc(ctx.db,"clients",id,"sentEmails",key),{
    ...stamp(ctx),admin:ctx.adminEmail,to:message.to,subject:message.subject,
    source:gmail?"gmail":"manual",sentAt:gmail?serverTimestamp():sentAt
  });
}

function manualEmail(ctx,c){
  const local=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
  const box=form("Log Sent Email",
    '<p>Save a record of an email already sent to '+ctx.escapeText(c.name)+'. No email will be sent.</p>'+
    '<label>Recipient<input required type="email" name="to" maxlength="254" value="'+ctx.escapeText(c.email)+'"></label>'+
    '<label>Subject<input required name="subject" maxlength="300"></label>'+
    '<label>Sent On<input type="datetime-local" required name="sent" value="'+local+'"></label>',async values=>{
      const sent=new Date(values.sent);
      if(!Number.isFinite(+sent)||+sent>Date.now())throw Error("Choose a past date and time.");
      if(!values.subject.trim())throw Error("Enter a subject.");
      await logEmail(ctx,c.id,{to:values.to.trim(),subject:values.subject.trim()},null,sent);
      ctx.toast("Email logged");
    });
  box.querySelector(".primary").textContent="Log Email";
}

function mountEmails(ctx,c,panel){
  const {db,btn,escapeText:h}=ctx;
  panel.innerHTML='<div class="split"><h2>Sent Emails</h2><div class="tools"><button class="log-mail">Log Sent Email</button>'+
    btn("Email Client","email-client",c.id,"primary")+'</div></div>'+
    '<p>Shared with admins. New emails accepted by Gmail through the dashboard appear here. Log earlier or external emails manually.</p>'+
    '<div class="mail-history">Loading history…</div><button class="more-mail" hidden>Show More</button>';
  panel.querySelector(".log-mail").onclick=()=>manualEmail(ctx,c);
  const list=panel.querySelector(".mail-history"),more=panel.querySelector(".more-mail");
  let stop,count=40;
  function listen(){
    stop?.();
    stop=onSnapshot(query(collection(db,"clients",c.id,"sentEmails"),orderBy("sentAt","desc"),limit(count+1)),snap=>{
      more.hidden=snap.docs.length<=count;
      list.innerHTML=snap.docs.slice(0,count).map(d=>{
        const row=d.data(),gmail=row.source==="gmail";
        const date=row.sentAt?.toDate().toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})||"Saving…";
        return '<div class="row"><div><strong>'+h(row.subject)+'</strong><small>To '+h(row.to)+'</small>'+
          '<small>'+(gmail?"From "+h(sender)+" · Sent by ":"Logged by ")+h(row.admin)+'</small></div>'+
          '<div><span class="tag '+(gmail?"paid":"open")+'">'+(gmail?"Gmail Accepted":"Manual Entry")+'</span><small>'+h(date)+'</small></div></div>';
      }).join("")||"<p>No emails logged yet.</p>";
    },()=>{more.hidden=true;list.textContent="Couldn’t load email history. Reopen Emails to retry.";});
  }
  more.onclick=()=>{count+=40;listen();};
  listen();
  return ()=>stop?.();
}

export function demoState(link,item,access){
  if(!item)return "Unavailable";
  if(item.version!==link.version)return "Version Changed";
  return access?.active&&access.version===link.version?"Active":"Locked";
}

function mountLinks(ctx,c,panel,potential){
  const {db,btn,escapeText:h,toast}=ctx;
  const links=collection(db,"clients",c.id,"linkedDemos");
  const controller=new AbortController();
  panel.innerHTML='<div class="split"><h2>Linked Demos</h2>'+btn("Manage Demos","nav","Demos","link")+'</div>'+
    '<p>'+(potential?"Link a published demo for the team. This does not grant access or send the link.":"Turn on Potential Client to link another demo. Existing links are retained.")+'</p>'+
    (potential?'<form class="tools"><select aria-label="Choose a Demo" required disabled></select><button class="primary" disabled>Link Demo</button></form>':"")+
    '<p role="status">Loading demos…</p><div class="linked-demos"></div>';
  const list=panel.querySelector(".linked-demos"),status=panel.querySelector("[role=status]");
  const picker=panel.querySelector("select"),submit=panel.querySelector(".primary");
  let items,rows,access,failed=false;
  const fail=()=>{failed=true;status.textContent="Couldn’t load demos. Reopen Demos to retry.";list.replaceChildren();if(picker)picker.disabled=submit.disabled=true;};
  function draw(){
    if(failed||!items||!rows||!access)return;
    status.textContent=rows.length?"":"No linked demos yet.";
    if(picker){
      const before=picker.value,available=items.filter(item=>!rows.some(row=>row.id===item.number));
      picker.replaceChildren(new Option(available.length?"Choose a Demo":"No More Demos Available",""));
      for(const d of available)picker.add(new Option("Demo #"+d.number+" · "+d.title,d.number));
      picker.value=available.some(item=>item.number===before)?before:"";
      picker.disabled=submit.disabled=!available.length;
    }
    list.innerHTML=rows.map(row=>{
      const item=items.find(d=>d.number===row.id),state=demoState(row,item,access.get(row.id));
      const live=state==="Active";
      const name=item&&item.version===row.version?" · "+h(item.title):"";
      return '<div class="row" data-demo-id="'+h(row.id)+'"><div><strong>Demo #'+h(row.id)+name+'</strong> <span class="tag '+(live?"paid":"")+'">'+state+'</span></div>'+
        '<div class="tools">'+(live?'<a href="/demo/#'+encodeURIComponent(row.id)+'" target="_blank" rel="noopener">Open</a><button class="copy">Copy Link</button>':"")+
        '<button class="danger unlink">Unlink</button></div></div>';
    }).join("");
  }
  if(picker)picker.form.onsubmit=async event=>{
    event.preventDefault();
    const item=items?.find(d=>d.number===picker.value);
    if(!item||failed||submit.disabled)return;
    submit.disabled=true;
    try{await setDoc(doc(links,item.number),{...stamp(ctx),version:item.version});toast("Demo linked");}
    catch{status.textContent="Couldn’t link this demo. Check the client’s status and retry.";}
    finally{submit.disabled=picker.disabled;}
  };
  list.onclick=async event=>{
    const button=event.target.closest("button");
    if(!button)return;
    const number=button.closest("[data-demo-id]").dataset.demoId;
    if(button.matches(".copy")){
      const url=location.origin+"/demo/#"+encodeURIComponent(number);
      try{await navigator.clipboard.writeText(url);toast("Demo link copied");}
      catch{window.prompt("Copy the demo link",url);}
    }else if(confirm("Unlink Demo #"+number+" from this profile? The demo and password will stay unchanged.")){
      try{await deleteDoc(doc(links,number));toast("Demo unlinked");}
      catch{toast("Couldn’t unlink the demo.");}
    }
  };
  const stopLinks=onSnapshot(links,snap=>{rows=snap.docs.map(d=>({id:d.id,version:d.data().version}));draw();},fail);
  const stopAccess=onSnapshot(collection(db,"demoAccess"),snap=>{access=new Map(snap.docs.map(d=>[d.id,d.data()]));draw();},fail);
  demoChoices(db,controller.signal).then(values=>{if(!controller.signal.aborted){items=values;draw();}}).catch(fail);
  return ()=>{controller.abort();stopLinks();stopAccess();};
}

export function mountOutreach(ctx,client,panel,tab,potential){
  return tab==="Emails"?mountEmails(ctx,client,panel):mountLinks(ctx,client,panel,potential);
}
