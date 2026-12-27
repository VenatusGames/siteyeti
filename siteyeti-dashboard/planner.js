import {collection,doc,runTransaction,serverTimestamp} from "firebase/firestore";
import {form} from "./clients.js";
import {paymentState} from "./functions/billing-core.js";
import {calendarDrag} from "./calendar-drag.js";

const stages=["Planned","In Progress","In Review","On Hold","Completed"];
const priorities=["High","Normal","Low"];
const labels={payment:"Payment",due:"Invoice Due",deadline:"Project Deadline",event:"Team Event"};
const pad=n=>String(n).padStart(2,"0");
const iso=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const dateOf=day=>new Date(day+"T12:00:00");
const validDay=day=>/^\d{4}-\d\d-\d\d$/.test(day)&&day>="1000-01-01"&&iso(dateOf(day))===day;
const pretty=day=>dateOf(day).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
const byDate=(a,b)=>(a.date||"9999").localeCompare(b.date||"9999")||(a.time||"").localeCompare(b.time||"")||a.title.localeCompare(b.title);

export function calendarEntries(data,projects,events,price){
  const entries=[];
  const names=new Map(data.clients.map(c=>[c.id,c.name]));
  for(const r of data.invoices){
    const paid=r.state==="paid",state=paymentState(r);
    if((!paid&&r.state!=="open")||state==="void")continue;
    const date=paid?(r.paidAt?.toDate?iso(r.paidAt.toDate()):""):r.invoice.due;
    if(!validDay(date))continue;
    const client=names.get(r.clientId)||r.invoice.client;
    const detail=[r.invoice.number,price(r.amount,r.invoice.currency),state!=="paid"&&state!=="open"?state:""].filter(Boolean);
    entries.push({kind:paid?"payment":"due",id:r.id,date,title:client,detail:detail.join(" · ")});
  }
  for(const [kind,rows] of [["deadline",projects],["event",events]]){
    for(const r of rows){
      if(!validDay(r.date))continue;
      const client=r.clientId?names.get(r.clientId)||"Former client":"";
      entries.push({kind,id:r.id,revision:r.revision,date:r.date,time:r.time,title:r.title,completed:kind==="deadline"&&r.status==="Completed",
        priority:kind==="deadline"?(priorities.includes(r.priority)?r.priority:"Normal"):null,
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
    if(old){
      const current=(await tx.get(ref)).data();
      if(!current||current.revision!==old.revision||current.date!==old.date)
        throw Error("This record changed. Reopen it before saving.");
    }
    if(!values)return tx.delete(ref);
    const changes={...values,revision:(old?.revision||0)+1,by:ctx.uid,updated:serverTimestamp()};
    if(old)tx.update(ref,changes);
    else tx.set(ref,changes);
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
    (project?'<div class="expense-fields">'+choices("status","Status",stages,"Planned")+choices("priority","Priority",priorities,"Normal")+'</div>':"")+
    '<div class="expense-fields"><label>'+(project?"Deadline":"Date")+'<input name="date" type="date" min="1000-01-01" max="9999-12-31" '+(project?"":"required")+
    ' value="'+h(old?.date??day)+'"></label>'+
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
    cards.push('<button class="panel project-card stage-'+stages.indexOf(p.status)+'" data-project="'+h(p.id)+'" data-priority="'+h(p.priority)+'">'+
      '<span class="split"><span class="tag">'+h(p.status)+'</span><small class="project-priority">'+h(p.priority)+' Priority</small></span>'+
      '<span class="project-name">'+h(p.title)+'</span><b>'+h(name)+'</b><span class="project-notes">'+h(p.notes)+'</span>'+
      '<span class="project-foot"><span>'+h(p.owner||"Unassigned")+'</span><strong class="'+(late?"danger":"")+'">'+
      (p.date?(late?"Overdue · ":"Due ")+pretty(p.date):"No deadline")+'</strong></span></button>');
  }
  return cards.join("")||'<div class="panel empty"><img src="assets/yeti-face.svg" alt=""><h2>'+(rows.length?"No Matching Projects":"Your First Project")+
    '</h2><p>'+(rows.length?"Try another status or search.":"Add a project and its deadline will appear on your team calendar.")+'</p></div>';
}

export function shiftMonth(day,step){
  const date=dateOf(day);
  const last=new Date(date.getFullYear(),date.getMonth()+step+1,0).getDate();
  date.setMonth(date.getMonth()+step,Math.min(date.getDate(),last));
  return iso(date);
}

// Already sorted by calendarEntries. Completed work and past payments stay on the board.
export function upcomingEntries(entries,today,clock){
  return entries.filter(e=>e.kind!=="payment"&&!e.completed&&
    (e.date>today||e.date===today&&(!e.time||e.time>=clock)));
}

const monthName=new Intl.DateTimeFormat("en-US",{month:"long"});
const monthShort=new Intl.DateTimeFormat("en-US",{month:"short"});
const dayTitle=new Intl.DateTimeFormat("en-US",{weekday:"long",month:"short",day:"numeric"});
const dayLabel=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric"});
const arrow=left=>'<svg class="arrow'+(left?' arrow-left':'')+'" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><use href="#action-arrow"/></svg>';
const move=(el,frames,duration=230)=>{
  if(!el.animate||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  return el.animate(frames,{duration,easing:"cubic-bezier(.2,.75,.26,1)"});
};

const icons={
  deadline:"M5 21V4m0 0c5-5 9 5 15 0v11c-6 5-10-5-15 0",
  due:"M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6m-6 4h4",
  payment:"M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0m5 0 3 3 5-6",
  event:"M4 5h16v15H4zM8 3v4m8-4v4M4 10h16M8 15h2m4 0h2"
};
function chooseCalendarItem(root,date,create){
  const dialog=document.createElement("dialog");
  dialog.className="product-dialog cal-create";
  dialog.setAttribute("aria-labelledby","cal-create-title");
  const option=(kind,label)=>'<button value="'+kind+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[kind]+'"/></svg>'+label+'</button>';
  dialog.innerHTML='<h2 id="cal-create-title">'+pretty(date)+'</h2><form method="dialog">'+
    option("event","New Event")+option("deadline","New Project")+'<button value="cancel" class="link">Cancel</button></form>';
  dialog.onclose=()=>{
    dialog.remove();
    if(root.isConnected&&["event","deadline"].includes(dialog.returnValue))create(dialog.returnValue==="deadline",undefined,date);
  };
  root.append(dialog);
  dialog.showModal();
}
const priorityAttr=e=>e.priority?' data-priority="'+e.priority+'"':"";
const eventLabel=e=>labels[e.kind]+(e.priority?" · "+e.priority+" Priority":"");
const movable=e=>e?.kind==="deadline"||e?.kind==="event";
const dragAttr=e=>movable(e)?' data-movable=""':"";
export function reschedule(ctx,entry,date){
  if(!movable(entry)||!validDay(date)||entry.date===date)return;
  return save(ctx,entry.kind==="deadline"?"projects":"calendarEvents",entry,{date});
}
// Give the most urgent deadline the front tile without reordering the agenda.
export function frontEvent(items){
  for(const priority of priorities){
    const deadline=items.find(e=>e.priority===priority&&!e.completed);
    if(deadline)return deadline;
  }
  return items[0];
}

function dayButton(d,day,today,items,h){
  const first=frontEvent(items),n=Number(d.slice(-2));
  const description=dayLabel.format(dateOf(d))+items.map(e=>", "+eventLabel(e)+" · "+e.title+(e.time?" · "+e.time:"")).join("");
  const date='<b>'+n+'</b>';
  const tile=first?'<span class="cal-tile '+first.kind+'"'+priorityAttr(first)+'>'+
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[first.kind]+'"/></svg>'+date+
    (items.length>1?'<small>+'+(items.length-1)+'</small>':"")+'</span>'+
    '<span class="cal-caption">'+h(first.title)+'</span>':date;
  return '<button class="cal-day '+(d.slice(0,7)!==day.slice(0,7)?"outside":"")+'"'+dragAttr(first)+' data-day="'+d+'" aria-pressed="'+(d===day)+
    '" tabindex="'+(d===day?0:-1)+'" aria-label="'+h(description)+'" title="'+h(description)+' · Double-click to add an event or project" '+(d===today?'aria-current="date"':'')+'>'+tile+'</button>';
}

function mountCalendar(ctx,grid,filter){
  const h=ctx.escapeText;
  let day=ctx.today(),today=day,entries=[],groups=new Map(),limit=6;
  grid.innerHTML='<section class="calendar-board" aria-label="Monthly Calendar">'+
    '<div aria-hidden="true" class="cal-rings">'+'<i></i>'.repeat(16)+'</div><div class="cal-sheet">'+
    '<div class="split"><h2 aria-live="polite"></h2><div class="tools">'+
    '<button data-shift="0">Today</button><button data-shift="-1" aria-label="Previous Month">'+arrow(true)+'</button>'+
    '<button data-shift="1" aria-label="Next Month">'+arrow(false)+'</button></div></div>'+
    '<div class="cal-week">'+["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(n=>'<b>'+n+'</b>').join("")+'</div>'+
    '<div class="cal-window"></div></div></section><div class="cal-side" role="complementary" aria-label="Calendar Agenda">'+
    '<section class="panel agenda"><div class="split"><h2 aria-live="polite"></h2><button class="link" data-new-event>+ Add Event</button></div>'+
    '<div class="day-items"></div></section><section class="panel upcoming"><h2>Upcoming Events <span class="cal-count"></span></h2>'+
    '<div class="upcoming-scroll"><div class="upcoming-list"></div><button class="link" data-more hidden>Show More</button></div></section></div>';
  const view=grid.querySelector(".cal-window"),title=grid.querySelector(".calendar-board h2");
  const agenda=grid.querySelector(".day-items"),heading=grid.querySelector(".agenda h2");
  const list=grid.querySelector(".upcoming-list"),more=grid.querySelector("[data-more]");
  const selected=()=>view.querySelector('[aria-pressed="true"]');
  const reveal=el=>move(el,[{opacity:.4,transform:"translateY(6px)"},{opacity:1,transform:"none"}]);
  const sheet=grid.querySelector(".cal-sheet"),paper=sheet.parentElement;
  let lastDays,finishTurn;
  function turn(previous,reverse){
    // Only the actual month is interactive. The copy is a short-lived paper layer.
    previous.inert=true;
    previous.setAttribute("aria-hidden","true");
    previous.classList.add("cal-copy");
    const curl=document.createElement("div");
    curl.className="cal-curl";
    paper.append(previous,curl);
    const top=reverse?sheet:previous;
    top.classList.add("cal-leaf");
    const options={duration:560,easing:"cubic-bezier(.42,.04,.18,1)",direction:reverse?"reverse":"normal",fill:"both"};
    const peel=top.animate([
      {clipPath:"polygon(0 0,100% 0,100% 100%,0 100%)"},
      {clipPath:"polygon(0 0,100% 0,100% 42%,0 51%)"},
      {clipPath:"polygon(0 0,100% 0,100% 0,0 0)"}
    ],options);
    const roll=curl.animate([
      {bottom:"0%",transform:"scaleY(.01)",opacity:0},
      {opacity:1,offset:.12},
      {bottom:"53%",transform:"rotate(-3.6deg) scaleY(.88)",offset:.5},
      {opacity:1,offset:.82},
      {bottom:"100%",transform:"scaleY(.38)",opacity:0}
    ],options);
    finishTurn=peel.onfinish=()=>{
      peel.onfinish=null;
      peel.cancel();
      roll.cancel();
      previous.remove();
      curl.remove();
      top.classList.remove("cal-leaf");
      finishTurn=null;
    };
  }
  function board(direction=0){
    const days=monthGrid(day).map(d=>dayButton(d,day,today,groups.get(d)||[],h)).join("");
    if(lastDays===days)return;
    lastDays=days;
    finishTurn?.();
    const previous=direction&&sheet.animate&&!matchMedia("(prefers-reduced-motion: reduce)").matches?sheet.cloneNode(true):null;
    const focused=view.contains(document.activeElement);
    title.innerHTML=monthName.format(dateOf(day))+' <span>'+day.slice(0,4)+'</span>';
    view.innerHTML='<div class="cal-days">'+days+'</div>';
    if(previous)turn(previous,direction<0);
    if(focused)selected()?.focus({preventScroll:true});
  }
  function details(jump){
    const items=groups.get(day)||[];
    heading.textContent=dayTitle.format(dateOf(day));
    if(items.length>1){
      const count=document.createElement("span");
      count.className="cal-count";
      count.textContent=items.length;
      count.setAttribute("aria-label",items.length+" events");
      heading.append(" ",count);
    }
    agenda.innerHTML=items.map((e,i)=>{
      const action=e.kind==="deadline"?'data-project="'+h(e.id)+'"':e.kind==="event"?'data-event="'+h(e.id)+'"':'data-action="edit" data-id="'+h(e.id)+'"';
      return '<button class="agenda-item" data-agenda="'+i+'" '+action+priorityAttr(e)+dragAttr(e)+'><span class="cal-mark '+e.kind+'">'+eventLabel(e)+(e.time?" · "+h(e.time):"")+
        '</span><strong>'+h(e.title)+'</strong><small>'+h(e.detail)+'</small></button>';
    }).join("")||'<p>No events for this day.</p>';
    const target=agenda.children[items.indexOf(jump)];
    agenda.scrollTop=target?target.offsetTop:0;
    if(target){
      target.focus({preventScroll:true});
      move(target,[{backgroundColor:"#cbe7ff"},{backgroundColor:"transparent"}],900);
    }
    if(jump&&matchMedia("(max-width: 960px)").matches)heading.scrollIntoView({block:"nearest"});
  }
  let upcoming=[],lastList;
  function showUpcoming(){
    const now=new Date();
    upcoming=upcomingEntries(entries,today,pad(now.getHours())+":"+pad(now.getMinutes()));
    const markup=upcoming.slice(0,limit).map((e,i)=>{
      const d=dateOf(e.date);
      return '<button class="upcoming-item" data-upcoming="'+i+'"'+priorityAttr(e)+dragAttr(e)+'><time datetime="'+h(e.date)+'" aria-label="'+pretty(e.date)+'">'+
        monthShort.format(d)+'<b>'+d.getDate()+'</b></time><span><strong title="'+h(e.title)+'">'+h(e.title)+'</strong>'+
        '<span class="cal-mark '+e.kind+'" title="'+eventLabel(e)+'">'+(e.priority?"Deadline · "+e.priority:eventLabel(e))+'</span>'+
        '<small>'+(e.date===today?"Today ":"")+h(e.time||"")+'</small></span>'+arrow(false)+'</button>';
    }).join("")||'<p>No upcoming events'+(filter.value?' for this filter':'')+'.</p>';
    grid.querySelector(".upcoming .cal-count").textContent=upcoming.length;
    if(lastList!==markup){
      lastList=markup;
      list.innerHTML=markup;
      list.parentElement.scrollTop=0;
      reveal(list);
    }
    more.hidden=limit>=upcoming.length;
  }
  function update(projects,events){
    today=ctx.today();
    entries=calendarEntries(ctx.data,projects,events,ctx.price).filter(e=>!filter.value||e.kind===filter.value);
    groups=new Map();
    for(const e of entries){
      if(!groups.has(e.date))groups.set(e.date,[]);
      groups.get(e.date).push(e);
    }
    board();
    details();
    showUpcoming();
  }
  function select(next,jump){
    if(!validDay(next))return;
    const old=day;
    day=next;
    if(old.slice(0,7)!==day.slice(0,7))board(day>old?1:-1);
    else{
      lastDays=null;
      const prev=selected(),cell=view.querySelector('[data-day="'+day+'"]');
      prev.tabIndex=-1;
      prev.setAttribute("aria-pressed","false");
      cell.tabIndex=0;
      cell.setAttribute("aria-pressed","true");
    }
    if(!jump)selected()?.focus({preventScroll:true});
    details(jump);
    if(old!==day||jump)reveal(agenda);
  }
  grid.onkeydown=e=>{
    if(!e.target.matches(".cal-day")||e.altKey||e.ctrlKey||e.metaKey)return;
    const offset={ArrowLeft:-1,ArrowRight:1,ArrowDown:7,ArrowUp:-7}[e.key];
    if(!offset&&!["PageUp","PageDown","Home"].includes(e.key))return;
    e.preventDefault();
    const d=dateOf(day);
    if(offset)d.setDate(d.getDate()+offset);
    select(offset?iso(d):e.key==="Home"?ctx.today():shiftMonth(day,e.key==="PageUp"?-1:1));
  };
  let start,stopped=false,saving=false;
  const drag=calendarDrag(grid,{
    resolve(d){
      if(saving)return;
      if(d.day)return frontEvent(groups.get(d.day)||[]);
      if(d.agenda!==undefined)return groups.get(day)?.[Number(d.agenda)];
      return upcoming[Number(d.upcoming)];
    },
    shift:step=>select(shiftMonth(day,step)),
    label:pretty,
    async drop(entry,next){
      if(stopped||saving||!validDay(next)||entry.date===next)return;
      saving=true;
      try{
        await reschedule(ctx,entry,next);
        if(stopped)return;
        select(next);
        ctx.toast((entry.kind==="deadline"?"Deadline":"Event")+" moved to "+pretty(next));
      }catch(error){
        if(!stopped)ctx.toast(error.code?"Couldn’t move this item. Check your connection and try again.":error.message);
      }finally{saving=false;}
    }
  });
  view.onpointerdown=e=>{start=!drag.pending()&&e.isPrimary&&e.pointerType==="touch"?[e.clientX,e.clientY]:null;};
  view.onpointercancel=()=>{start=null;};
  view.onpointerup=e=>{
    if(!start)return;
    const dx=e.clientX-start[0],dy=e.clientY-start[1];
    start=null;
    if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.6)select(shiftMonth(day,dx<0?1:-1));
  };
  const timer=setInterval(()=>{
    if(today!==ctx.today()){today=ctx.today();board();}
    showUpcoming();
  },60000);
  return {update,select,get day(){return day;},stop(){stopped=true;drag.stop();clearInterval(timer);finishTurn?.();},navigate(d){
    if(d.day)select(d.day);
    if(d.shift)select(d.shift==="0"?ctx.today():shiftMonth(day,Number(d.shift)));
    if(d.upcoming){
      const item=upcoming[Number(d.upcoming)];
      select(item.date,item);
    }
    if("more" in d){
      const first=limit;
      limit+=6;
      showUpcoming();
      const item=list.children[first];
      if(item){list.parentElement.scrollTop=item.offsetTop;item.focus({preventScroll:true});}
    }
  }};
}

export function mountPlanner(ctx,section,container,actions){
  const projects=section==="Projects";
  let calendar,stopped=false;
  const groups=projects?["projects"]:["projects","calendarEvents"];
  const rows={},stops=[];
  actions.innerHTML='<button class="primary" disabled>+ New '+(projects?"Project":"Event")+'</button>';
  const add=actions.firstElementChild;
  container.innerHTML='<section class="planner"><div class="planner-tools">'+(projects?
    '<input type="search" aria-label="Search projects" placeholder="Search projects, clients or team…"><select aria-label="Project status"><option value="">All Statuses</option>'+stages.map(s=>'<option>'+s+'</option>').join("")+'</select>':
    '<div class="cal-legend">'+Object.entries(labels).map(([k,v])=>'<span class="cal-mark '+k+'">'+v+
      (k==="deadline"?priorities.map(p=>'<span data-priority="'+p+'">'+p+'</span>').join(""):"")+'</span>').join("")+
    '</div><select aria-label="Event type"><option value="">All Events</option>'+Object.entries(labels).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("")+'</select>')+
    '</div><div class="'+(projects?"project-grid":"calendar-layout")+'">Loading…</div></section>';
  const root=container.firstElementChild,grid=root.lastElementChild,filter=root.querySelector("select"),search=root.querySelector("input");
  function refresh(){
    if(stopped||!groups.every(g=>rows[g]))return;
    add.disabled=false;
    if(projects)grid.innerHTML=projectGrid(ctx,rows.projects,search.value,filter.value);
    else{
      calendar??=mountCalendar(ctx,grid,filter);
      calendar.update(rows.projects,rows.calendarEvents);
    }
  }
  const open=(project,old,date=calendar?.day||"")=>editor(ctx,project,old,date,values=>{
    if(stopped)return;
    if(!old){filter.value="";if(search)search.value="";}
    refresh();
    if(calendar&&values.date)calendar.select(values.date);
  });
  add.onclick=()=>open(projects);
  filter.onchange=refresh;
  if(search)search.oninput=refresh;
  let lastDay,lastTap;
  grid.onclick=e=>{
    const button=e.target.closest("button");
    // The first click on an adjacent month replaces the grid under the pointer.
    // Keep that original date even if the second click lands on a different cell.
    const date=button?.dataset.day;
    const touch=e.pointerType==="touch";
    const twice=e.detail===2||touch&&e.timeStamp-lastTap<350&&lastDay===date;
    if(calendar&&!stopped&&lastDay&&twice&&e.target.closest(".calendar-board")){
      chooseCalendarItem(root,lastDay,open);
      lastDay=lastTap=undefined;
      return;
    }
    lastDay=date;
    lastTap=touch?e.timeStamp:undefined;
    if(!button||button.dataset.action)return;
    const d=button.dataset;
    if("project" in d)return open(true,rows.projects.find(p=>p.id===d.project));
    if("event" in d)return open(false,rows.calendarEvents.find(p=>p.id===d.event));
    if("newEvent" in d)return open(false);
    calendar?.navigate(d);
    if(date&&e.detail===0&&calendar)chooseCalendarItem(root,date,open);
  };
  for(const group of groups)stops.push(ctx.watchPlanning(group,collection(ctx.db,group),snap=>{
    rows[group]=snap.docs.map(d=>({...d.data(),id:d.id}));
    refresh();
  },()=>{
    stopped=true;
    calendar?.stop();
    add.disabled=true;
    grid.textContent="Couldn’t load team planning. Reopen the page to retry.";
  }));
  return {section,refresh,stop(){stopped=true;calendar?.stop();stops.forEach(stop=>stop());}};
}
