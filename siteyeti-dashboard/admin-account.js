import {deleteField,serverTimestamp,setDoc} from "firebase/firestore";
import {form} from "./clients.js";
import {signatureFields} from "./proposals.js";
import {signaturePad} from "./signature-pad.js";

export function editAdminAccount(ref,{uid,escapeText:h,toast,proposalSignature:saved},replyName,setup=false){
  const preview=saved?.image?'<img alt="Saved proposal signature" src="'+h(saved.image)+'">':
    saved?'<strong>'+h(saved.name)+'</strong>':"";
  const box=form("My Account",
    '<label>Reply name<input name="reply" required maxlength="60" value="'+h(replyName)+'" placeholder="Your name"></label>'+
    '<small>Shown on chat replies and alongside your proposal signature.</small>'+
    '<section class="account-mark"><h3>Proposal Signature</h3>'+
    '<p>Added when you share a proposal. Contracts and invoices are signed separately.</p>'+
    '<div class="saved-mark">'+preview+'</div><div class="tools">'+
    '<button class="edit-mark" type="button">'+(saved?"Replace signature":"Add signature")+'</button>'+
    (saved?'<button class="remove-mark link danger" type="button">Remove</button>':"")+'</div></section>'+
    signatureFields("Proposal signature","Use this signature on proposals I sign and share. Contracts and invoices are signed separately.")+
    '<button class="back-mark link" type="button">Cancel signature change</button>',
    async values=>{
      const name=values.reply.trim();
      if(!name)throw Error("Enter a reply name.");
      const patch={name,by:uid,updated:serverTimestamp()};
      if(!field.hidden){
        if(!consent.checked)throw Error("Confirm how this signature will be used.");
        if(typed.hidden?!pad.hasInk:!/[\p{L}]/u.test(typed.value))throw Error("Draw a signature or type your name.");
        patch.proposalSignature=typed.hidden?{image:pad.image(30000)}:{name:typed.value.trim()};
      }else if(remove)patch.proposalSignature=deleteField();
      // Replace the whole mark when switching methods. Reply-only edits leave it intact.
      await setDoc(ref,patch,{mergeFields:Object.keys(patch)});
      toast(remove?"Signature removed. Shared proposals are unchanged.":"Account saved");
    });
  box.classList.add("admin-account");
  const find=selector=>box.querySelector(selector);
  const field=find("fieldset"),typed=find("#proposal-name"),consent=find("#proposal-consent");
  const pad=signaturePad({typed,canvas:find("canvas"),draw:find("#proposal-draw"),
    type:find("#proposal-type"),clear:find("#proposal-clear"),changed(){consent.checked=false;}});
  let remove=false;
  function edit(on){
    find(".account-mark").hidden=on;
    field.hidden=field.disabled=find(".back-mark").hidden=!on;
    find('[role="alert"]').textContent="";
    if(on){consent.checked=false;pad.reset();pad.setMode(false);}
  }
  find(".edit-mark").onclick=()=>{remove=false;edit(true);};
  find(".back-mark").onclick=()=>edit(false);
  if(saved)find(".remove-mark").onclick=()=>{
    remove=!remove;
    find(".saved-mark").hidden=remove;
    find(".remove-mark").textContent=remove?"Undo removal":"Remove";
    find(".edit-mark").hidden=remove;
  };
  edit(setup);
}
