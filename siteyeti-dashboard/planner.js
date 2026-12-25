import {collection,doc,onSnapshot,runTransaction,serverTimestamp} from "firebase/firestore";
import {form} from "./clients.js";
import {paymentState} from "./functions/billing-core.js";

const stages=["Planned","In Progress","In Review","On Hold","Completed"];
const labels={payment:"Payment",due:"Invoice Due",deadline:"Project Deadline",event:"Team Event"};
const pad=n=>String(n).padStart(2,"0");
const iso=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const dateOf=day=>new Date(day+"T12:00:00");
const pretty=day=>dateOf(day).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
const byDate=(a,b)=>(a.date||"9999").localeCompare(b.date||"9999")||(a.time||"").localeCompare(b.time||"")||a.title.localeCompare(b.title);

export function calendarEntries(data,projects,events,price){
  const entries=[];
  const names=new Map(data.clients.map(c=>[c.id,c.name]));
  for(const r of data.invoices){
    const paid=r.state==="paid",state=paymentState(r);
    if((!paid&&r.state!=="open")||state==="void")continue;
    const date=paid?(r.paidAt?.toDate?iso(r.paidAt.toDate()):""):r.invoice.due;
    if(!date)continue;
    const client=names.get(r.clientId)||r.invoice.client;
    const detail=[r.invoice.number,price(r.amount,r.invoice.currency),state!=="paid"&&state!=="open"?state:""].filter(Boolean);
    entries.push({kind:paid?"payment":"due",id:r.id,date,title:client,detail:detail.join(" · ")});
  }
  for(const [kind,rows] of [["deadline",projects],["event",events]]){
    for(const r of rows){
      if(!r.date)continue;
      const client=r.clientId?names.get(r.clientId)||"Former client":"";
      entries.push({kind,id:r.id,date:r.date,time:r.time,title:r.title,
        detail:[client,r.status,r.owner,r.notes].filter(Boolean).join(" · ")});
    }
  }
  return entries.sort(byDate);
}

export function monthGrid(day){
  const d=dateOf(day);
  d.setDate(1);
  const offset=d.getDay();
  const end=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
  return Array.from({length:7*Math.ceil((offset+end)/7)},(_,i)=>{
    const date=new Date(d.getFullYear(),d.getMonth(),1+i-offset);
    return iso(date);
  });
}

async function save(ctx,group,old,values){
  const ref=old?doc(ctx.db,group,old.id):doc(collection(ctx.db,group));
  await runTransaction(ctx.db,async tx=>{
    if(old&&(await tx.get(ref)).data()?.revision!==old.revision)
      throw Error("This record changed. Reopen it before saving.");
    if(!values)return tx.delete(ref);
    tx.set(ref,{...values,revision:(old?.revision||0)+1,by:ctx.uid,updated:serverTimestamp()});
  });
}

function editor(ctx,project,old,day,after){
  const {escapeText:h,data}=ctx;
  const group=project?"projects":"calendarEvents",label=project?"Project":"Event";
  const option=(value,label,current)=>'<option value="'+h(value)+'" '+(value===current?"selected":"")+'>'+h(label)+'</option>';
  const choices=(name,title,list,initial)=>'<label>'+title+'<select name="'+name+'">'+list.map(v=>option(v,v,old?.[name]||initial)).join("")+'</select></label>';
  const clients=[...data.clients].sort((a,b)=>a.name.localeCompare(b.name));
  if(old?.clientId&&!clients.some(c=>c.id===old.clientId))clients.push({id:old.clientId,name:"Former client"});
  const box=form((old?"Edit ":"New ")+label,
    '<label>'+label+' Name<input name="title" maxlength="120" required value="'+h(old?.title)+'"></label>'+
    '<label>Client<select name="clientId"><option value="">VGDev LLC · Internal</option>'+
    clients.map(c=>option(c.id,c.name,old?.clientId)).join("")+'</select></label>'+
    (project?'<div class="expense-fields">'+choices("status","Status",stages,"Planned")+choices("priority","Priority",["High","Normal","Low"],"Normal")+'</div>':"")+
    '<div class="expense-fields"><label>'+(project?"Deadline":"Date")+'<input name="date" type="date" min="1000-01-01" max="9999-12-31" '+(project?"":"required")+
    ' value="'+h(old?.date??(project?"":day))+'"></label>'+
    (project?'<label>Assigned to<input name="owner" maxlength="80" placeholder="Team member" value="'+h(old?.owner)+'"></label>':
    '<label>Time (optional)<input name="time" type="time" value="'+h(old?.time)+'"></label>')+'</div>'+
    '<label>Notes<textarea name="notes" maxlength="4000" rows="4">'+h(old?.notes)+'</textarea></label>'+
    '<small>Visible only to siteYeti admins.'+(project?"":" Times display as entered for the whole team.")+'</small>',async v=>{
      for(const key of ["title","notes","owner"])if(key in v)v[key]=v[key].trim();
      if(!v.title)throw Error("Enter a name.");
      if(old&&Object.keys(v).every(key=>v[key]===old[key]))return ctx.toast("No changes");
      await save(ctx,group,old,v);
      after(v);
      ctx.toast(label+" saved");
    });
  box.classList.add("planner-dialog");
  if(!old)return;
  const remove=document.createElement("button");
  remove.type="button";
  remove.className="link danger";
  remove.textContent="Delete "+label;
  box.querySelector("footer").prepend(remove);
  remove.onclick=async()=>{
    if(!confirm('Delete “'+old.title+'” for all admins?'))return;
    const submit=box.querySelector(".primary");
    submit.disabled=remove.disabled=true;
    try{await save(ctx,group,old,null);box.close();ctx.toast(label+" deleted");}
    catch(err){box.querySelector("[role=alert]").textContent=err.message;}
    finally{submit.disabled=remove.disabled=false;}
  };
}

function projectGrid(ctx,rows,search,status){
  const {data,escapeText:h,today}=ctx;
  const names=new Map(data.clients.map(c=>[c.id,c.name]));
  const cards=[];
  for(const p of [...rows].sort((a,b)=>Number(a.status==="Completed")-Number(b.status==="Completed")||byDate(a,b))){
    const name=p.clientId?names.get(p.clientId)||"Former client":"VGDev LLC";
    if(status&&p.status!==status)continue;
    if(![p.title,p.notes,p.owner,name,p.priority].join(" ").toLowerCase().includes(search.trim().toLowerCase()))continue;
    const late=p.date&&p.date<today()&&p.status!=="Completed";
    cards.push('<button class="panel project-card stage-'+stages.indexOf(p.status)+'" data-project="'+h(p.id)+'">'+
      '<span class="split"><span class="tag">'+h(p.status)+'</span><small class="'+(p.priority==="High"?"danger":"")+'">'+h(p.priority)+' Priority</small></span>'+
      '<span class="project-name">'+h(p.title)+'</span><b>'+h(name)+'</b><span class="project-notes">'+h(p.notes)+'</span>'+
      '<span class="project-foot"><span>'+h(p.owner||"Unassigned")+'</span><strong class="'+(late?"danger":"")+'">'+
      (p.date?(late?"Overdue · ":"Due ")+pretty(p.date):"No deadline")+'</strong></span></button>');
  }
  return cards.join("")||'<div class="panel empty"><img src="assets/yeti-face.svg" alt=""><h2>'+(rows.length?"No Matching Projects":"Your First Project")+
    '</h2><p>'+(rows.length?"Try another status or search.":"Add a project and its deadline will appear on your team calendar.")+'</p></div>';
}

function calendar(ctx,projects,events,day,filter){
  const {escapeText:h,today}=ctx;
  const groups=new Map();
  for(const e of calendarEntries(ctx.data,projects,events,ctx.price)){
    if(filter&&e.kind!==filter)continue;
    if(!groups.has(e.date))groups.set(e.date,[]);
    groups.get(e.date).push(e);
  }
  const days=monthGrid(day).map(d=>{
    const list=groups.get(d)||[];
    return '<button class="cal-day '+(d.slice(0,7)!==day.slice(0,7)?"outside":"")+'" data-day="'+d+'" aria-pressed="'+(d===day)+
      '" aria-label="'+pretty(d)+', '+list.length+' events" '+(d===today()?'aria-current="date"':'')+'><b>'+Number(d.slice(-2))+'</b>'+
      list.slice(0,2).map(e=>'<span class="cal-mark '+e.kind+'" title="'+h(labels[e.kind]+" · "+e.title)+'">'+h(e.title)+'</span>').join("")+
      (list.length>2?'<small>+'+(list.length-2)+'</small>':"")+'</button>';
  }).join("");
  const items=(groups.get(day)||[]).map(e=>{
    const action=e.kind==="deadline"?'data-project="'+h(e.id)+'"':e.kind==="event"?'data-event="'+h(e.id)+'"':'data-action="edit" data-id="'+h(e.id)+'"';
    return '<button class="agenda-item" '+action+'><span class="cal-mark '+e.kind+'">'+labels[e.kind]+(e.time?" · "+h(e.time):"")+
      '</span><strong>'+h(e.title)+'</strong><small>'+h(e.detail)+'</small></button>';
  }).join("");
  return '<div class="panel calendar-board"><div class="split"><h2>'+dateOf(day).toLocaleDateString("en-US",{month:"long",year:"numeric"})+
    '</h2><div class="tools"><button data-shift="-1">Previous</button><button data-shift="0">Today</button><button data-shift="1">Next</button></div></div>'+
    '<div class="cal-week">'+["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(n=>'<b>'+n+'</b>').join("")+'</div><div class="cal-days">'+days+
    '</div></div><section class="panel agenda"><h2>'+pretty(day)+'</h2>'+ (items||'<p>No events for this day.</p>')+
    '<button class="link" data-new-event>+ Add Event</button></section>';
}

export function mountPlanner(ctx,section,container,actions){
  const projects=section==="Projects";
  let day=ctx.today(),stopped=false;
  const groups=projects?["projects"]:["projects","calendarEvents"];
  const rows={},stops=[];
  actions.innerHTML='<button class="primary" disabled>+ New '+(projects?"Project":"Event")+'</button>';
  const add=actions.firstElementChild;
  container.innerHTML='<section class="planner"><div class="planner-tools">'+(projects?
    '<input type="search" aria-label="Search projects" placeholder="Search projects, clients or team…"><select aria-label="Project status"><option value="">All Statuses</option>'+stages.map(s=>'<option>'+s+'</option>').join("")+'</select>':
    '<div class="cal-legend">'+Object.entries(labels).map(([k,v])=>'<span class="cal-mark '+k+'">'+v+'</span>').join("")+
    '</div><select aria-label="Event type"><option value="">All Events</option>'+Object.entries(labels).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("")+'</select>')+
    '</div><div class="'+(projects?"project-grid":"calendar-layout")+'">Loading…</div></section>';
  const root=container.firstElementChild,grid=root.lastElementChild,filter=root.querySelector("select"),search=root.querySelector("input");
  function refresh(){
    if(stopped||!groups.every(g=>rows[g]))return;
    add.disabled=false;
    grid.innerHTML=projects?projectGrid(ctx,rows.projects,search.value,filter.value):calendar(ctx,rows.projects,rows.calendarEvents,day,filter.value);
  }
  const open=(project,old)=>editor(ctx,project,old,day,values=>{
    if(!projects&&values.date)day=values.date;
    if(!old){filter.value="";if(search)search.value="";}
    refresh();
  });
  add.onclick=()=>open(projects);
  filter.onchange=refresh;
  if(search)search.oninput=refresh;
  grid.onclick=e=>{
    const button=e.target.closest("button");
    if(!button||button.dataset.action)return;
    const d=button.dataset;
    if("project" in d)return open(true,rows.projects.find(p=>p.id===d.project));
    if("event" in d)return open(false,rows.calendarEvents.find(p=>p.id===d.event));
    if("newEvent" in d)return open(false);
    if(d.day)day=d.day;
    if(d.shift){
      const date=dateOf(day);
      date.setDate(1);
      date.setMonth(date.getMonth()+Number(d.shift));
      day=d.shift==="0"?ctx.today():iso(date);
    }
    refresh();
    grid.querySelector('[data-day="'+day+'"]')?.focus({preventScroll:true});
  };
  for(const group of groups)stops.push(onSnapshot(collection(ctx.db,group),snap=>{
    rows[group]=snap.docs.map(d=>({...d.data(),id:d.id}));
    refresh();
  },()=>{
    stopped=true;
    add.disabled=true;
    grid.textContent="Couldn’t load team planning. Reopen the page to retry.";
  }));
  return {section,refresh,stop(){stopped=true;stops.forEach(stop=>stop());}};
}
