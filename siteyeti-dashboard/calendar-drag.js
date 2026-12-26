// Track the original item, not a day or list index that can change during a live update.
// Capture on the stable calendar container so rendering a new month doesn't break a drag.
export function calendarDrag(grid,{resolve,shift,label,drop}){
  const controller=new AbortController();
  const listen=(el,type,fn)=>el.addEventListener(type,fn,{capture:true,signal:controller.signal});
  let drag,ignoreClick=false;
  function hit(x,y){
    const node=document.elementFromPoint(x,y)?.closest(".cal-day,[data-shift]");
    return grid.contains(node)&&!node.closest(".cal-copy")?node:null;
  }
  function cancel(){
    if(!drag)return;
    const {source,id,ghost,target,frame,timer}=drag;
    drag=null;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    target?.classList.remove("cal-drop");
    source.classList.remove("cal-moving");
    grid.classList.remove("cal-dragging");
    ghost?.remove();
    if(grid.hasPointerCapture(id))grid.releasePointerCapture(id);
  }
  function paint(){
    const d=drag;
    d.frame=0;
    const {x,y,ghost}=d;
    const target=hit(x,y);
    if(target!==d.target){
      clearTimeout(d.timer);
      d.target?.classList.remove("cal-drop");
      d.target=target;
      const date=target?.dataset.day,step=Number(target?.dataset.shift);
      target?.classList.toggle("cal-drop",!!step||!!date&&date!==d.entry.date);
      d.hint.textContent=date?label(date):step?"Hold to change month":"Drop on a date";
      if(step)d.timer=setTimeout(()=>shift(step),600);
    }
    const left=Math.max(6,Math.min(innerWidth-ghost.offsetWidth-6,x-ghost.offsetWidth/2));
    ghost.style.transform="translate("+left+"px,"+(y<90?y+24:y-ghost.offsetHeight-22)+"px)";
    // Reach the board from the stacked mobile agenda without ending the gesture.
    const scroll=y<44?-10:y>innerHeight-44?10:0;
    if(scroll){
      const before=scrollY;
      window.scrollBy({top:scroll,behavior:"instant"});
      if(scrollY!==before)d.frame=requestAnimationFrame(paint);
    }
  }
  listen(grid,"pointerdown",e=>{
    if(!e.isPrimary)return cancel();
    ignoreClick=false;
    const source=e.target.closest("[data-movable]");
    if(!source||e.button!==0||source.closest(".cal-copy"))return;
    // Leave the rest of each row available for touch scrolling and month swipes.
    if(e.pointerType!=="mouse"&&!e.target.closest(".cal-tile,.cal-caption,time,.cal-mark"))return;
    const entry=resolve(source.dataset);
    if(entry)drag={entry,source,id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  listen(window,"pointermove",e=>{
    if(drag?.id!==e.pointerId)return;
    const d=drag;
    if(!d.ghost){
      if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;
      grid.setPointerCapture(d.id);
      ignoreClick=true;
      grid.classList.add("cal-dragging");
      d.source.classList.add("cal-moving");
      d.ghost=document.createElement("div");
      d.ghost.className="cal-ghost";
      d.ghost.setAttribute("aria-hidden","true");
      const title=document.createElement("strong");
      title.textContent=d.entry.title;
      d.hint=document.createElement("span");
      d.ghost.append(title,d.hint);
      document.body.append(d.ghost);
    }
    d.x=e.clientX;
    d.y=e.clientY;
    if(!d.frame)d.frame=requestAnimationFrame(paint);
  });
  listen(window,"pointerup",e=>{
    if(drag?.id!==e.pointerId)return;
    const {entry,ghost}=drag;
    const date=ghost&&hit(e.clientX,e.clientY)?.dataset.day;
    cancel();
    if(date&&date!==entry.date)drop(entry,date);
  });
  listen(grid,"click",e=>{
    if(ignoreClick&&e.detail){e.preventDefault();e.stopImmediatePropagation();}
  });
  listen(window,"pointercancel",e=>{if(drag?.id===e.pointerId)cancel();});
  listen(grid,"lostpointercapture",e=>{if(e.target===grid&&drag?.id===e.pointerId)cancel();});
  listen(window,"keydown",e=>{if(e.key==="Escape")cancel();});
  listen(window,"blur",e=>{if(e.target===window)cancel();});
  return {pending:()=>!!drag,stop(){cancel();controller.abort();}};
}

