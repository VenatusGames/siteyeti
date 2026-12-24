// Keep the safe action first for keyboard users. Escape also cancels.
export function confirmRemoval(type,record,details){
  const box=document.createElement("dialog");
  box.className="product-dialog removal-dialog";
  box.setAttribute("aria-labelledby","removal-title");
  box.setAttribute("aria-describedby","removal-record removal-details");
  box.innerHTML='<h2 id="removal-title"></h2><strong id="removal-record"></strong>'+
    '<p id="removal-details"></p><form method="dialog"><footer>'+
    '<button value="cancel" autofocus>Cancel</button><button class="remove" value="delete"></button></footer></form>';
  const label="Delete "+type.replace(/\b[a-z]/g,letter=>letter.toUpperCase());
  box.querySelector("h2").textContent=label+"?";
  box.querySelector("strong").textContent=record;
  box.querySelector("p").textContent=details+" This can’t be undone.";
  box.querySelector(".remove").textContent=label;
  document.body.append(box);
  return new Promise(resolve=>{
    box.onclose=()=>{
      box.remove();
      resolve(box.returnValue==="delete");
    };
    box.showModal();
  });
}
