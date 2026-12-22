const size=256;
const maxLength=80000;

export function initials({name}){
  return name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase();
}

export function clientAvatar(client,h){
  const photo=client.photo;
  const valid=typeof photo==="string"&&photo.length<=maxLength&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo);
  return '<span class="avatar" aria-hidden="true">'+(valid?'<img src="'+photo+'" alt="">':h(initials(client)))+'</span>';
}

export const pictureFields=`<div class="picture-editor">
  <div class="picture-preview"></div>
  <div class="picture-options">
    <strong>Profile picture</strong>
    <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Profile picture" hidden>
    <div class="tools">
      <button type="button" class="picture-choose">Upload picture</button>
      <button type="button" class="picture-remove link danger">Remove</button>
    </div>
    <small>JPG, PNG or WebP · Up to 10 MB</small>
  </div>
  <div class="picture-crop" hidden>
    <div class="finance-tabs" role="group" aria-label="Picture sizing">
      <button type="button" data-size="fit" aria-pressed="true">Fit</button>
      <button type="button" data-size="fill" aria-pressed="false">Fill</button>
    </div>
    <input type="range" min="0" max="100" value="50" aria-label="Crop position" hidden>
  </div>
  <p class="picture-error danger" role="status"></p>
</div>`;

// Only the small re-encoded square is saved. Keep the source local to this dialog.
function thumbnail(image,fill,position){
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#fff";
  ctx.fillRect(0,0,size,size);
  ctx.imageSmoothingQuality="high";
  const scale=size/(fill?Math.min:Math.max)(image.width,image.height);
  const w=image.width*scale,h=image.height*scale;
  const offset=fill?position/100:0.5;
  ctx.drawImage(image,(size-w)*offset,(size-h)*offset,w,h);
  for(const quality of [0.9,0.78,0.62]){
    const photo=canvas.toDataURL("image/jpeg",quality);
    if(photo.startsWith("data:image/jpeg;")&&photo.length<=maxLength)return photo;
  }
  throw Error("This picture couldn’t be resized. Try another image.");
}

export function bindPicture(box,client,h){
  const field=selector=>box.querySelector(selector);
  const preview=field(".picture-preview"),name=field('[name="name"]');
  const choose=field(".picture-choose"),remove=field(".picture-remove"),file=field('[type="file"]');
  const crop=field(".picture-crop"),position=field('[type="range"]'),error=field(".picture-error");
  const submit=field("footer .primary");
  let photo=client?.photo||"",image=null,fill=false,pending=false;
  function render(){
    preview.innerHTML=clientAvatar({photo,name:name.value||"?"},h);
    choose.textContent=pending?"Loading…":photo?"Replace picture":"Upload picture";
    remove.hidden=!photo;
    crop.hidden=!image||image.width===image.height;
    position.hidden=!fill;
    for(const b of crop.querySelectorAll("button"))b.setAttribute("aria-pressed",String(fill===(b.dataset.size==="fill")));
  }
  function resize(){
    photo=thumbnail(image,fill,position.value);
    render();
  }
  name.addEventListener("input",()=>{if(!photo)render();});
  choose.onclick=()=>file.click();
  file.onchange=async()=>{
    const upload=file.files[0];
    file.value="";
    if(!upload)return;
    error.textContent="";
    if(!["image/jpeg","image/png","image/webp"].includes(upload.type)){
      error.textContent="Choose a JPG, PNG or WebP image.";
      return;
    }
    if(upload.size>10*1024*1024){
      error.textContent="Choose a picture smaller than 10 MB.";
      return;
    }
    submit.disabled=choose.disabled=remove.disabled=pending=true;
    render();
    let next;
    try{
      next=await createImageBitmap(upload);
      if(!box.open)return;
      const result=thumbnail(next,false,50);
      image?.close();
      image=next;
      photo=result;
      fill=false;
      position.value="50";
    }catch{
      error.textContent="Couldn’t read this picture. Try another JPG, PNG or WebP.";
    }finally{
      if(next!==image)next?.close();
      submit.disabled=choose.disabled=remove.disabled=pending=false;
      render();
    }
  };
  crop.onclick=e=>{
    if(!e.target.dataset.size)return;
    fill=e.target.dataset.size==="fill";
    resize();
  };
  position.oninput=resize;
  remove.onclick=()=>{
    image?.close();
    image=null;
    photo="";
    error.textContent="";
    render();
    choose.focus();
  };
  box.addEventListener("close",()=>image?.close(),{once:true});
  render();
  return ()=>{
    if(pending)throw Error("Wait for the picture to load.");
    return photo;
  };
}
