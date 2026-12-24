// Both signing screens keep ink and text separate until the signer submits.
// Switching modes never turns a previously typed name into a drawing.
export function signaturePad({canvas,typed,draw,type,clear,changed}){
  const ctx=canvas.getContext("2d");
  let pointer=null,previous,hasInk=false;
  const blocked=()=>canvas.hidden||draw.matches(":disabled");
  function setMode(drawing){
    canvas.hidden=!drawing;
    typed.hidden=drawing;
    draw.setAttribute("aria-pressed",String(drawing));
    type.setAttribute("aria-pressed",String(!drawing));
    if(!drawing)typed.focus();
  }
  function reset(){
    pointer=null;
    hasInk=false;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    typed.value="";
  }
  function point(event){
    const rect=canvas.getBoundingClientRect();
    return [(event.clientX-rect.left)*canvas.width/rect.width,(event.clientY-rect.top)*canvas.height/rect.height];
  }
  function stroke(event){
    if(event.pointerId!==pointer||blocked())return;
    const next=point(event);
    if(next[0]===previous[0]&&next[1]===previous[1])return;
    ctx.beginPath();
    ctx.moveTo(...previous);
    ctx.lineTo(...next);
    ctx.stroke();
    previous=next;
    if(!hasInk){hasInk=true;changed();}
  }
  canvas.onpointerdown=event=>{
    if(blocked()||pointer!==null||event.button!==0)return;
    pointer=event.pointerId;
    canvas.setPointerCapture(pointer);
    ctx.lineCap=ctx.lineJoin="round";
    ctx.lineWidth=6;
    ctx.strokeStyle="#163958";
    previous=point(event);
    changed();
  };
  canvas.onpointermove=stroke;
  canvas.onpointerup=event=>{
    if(event.pointerId!==pointer)return;
    stroke(event);
    pointer=null;
    changed();
  };
  canvas.onlostpointercapture=event=>{
    if(event.pointerId===pointer){pointer=null;changed();}
  };
  typed.oninput=changed;
  draw.onclick=()=>{if(canvas.hidden){setMode(true);changed();}};
  type.onclick=()=>{if(typed.hidden){setMode(false);changed();}};
  clear.onclick=()=>{
    if(typed.hidden){
      pointer=null;
      hasInk=false;
      ctx.clearRect(0,0,canvas.width,canvas.height);
    }else{
      typed.value="";
      typed.focus();
    }
    changed();
  };
  function image(maxLength=150000){
    const out=document.createElement("canvas");
    for(const width of [1200,800,500,320]){
      out.width=width;
      out.height=width*0.3;
      const pen=out.getContext("2d");
      if(typed.hidden)pen.drawImage(canvas,0,0,out.width,out.height);
      else{
        pen.scale(width/1200,width/1200);
        pen.fillStyle="#163958";
        pen.font='italic 145px "Segoe Script", "Brush Script MT", cursive';
        pen.textAlign="center";
        pen.fillText(typed.value.trim(),600,225,1120);
      }
      const png=out.toDataURL("image/png");
      if(png.length<=maxLength)return png;
    }
    throw Error("This signature is too large. Clear it and try again.");
  }
  return {setMode,reset,image,get hasInk(){return hasInk&&pointer===null;}};
}
