import {doc,runTransaction,serverTimestamp} from "firebase/firestore";
import {documentBanner,agreementSheet,agreementParts} from "./document-cards.js";

const standard={id:"default",revision:0,title:"Web Services Agreement",body:`1. Parties and Scope
VGDev LLC, operating as siteYeti, and the client named in the attached proposal agree to the work the client approved. The approved proposal sets the scope, prices, billing intervals and project notes. It controls payment deadlines and refund exceptions only where expressly stated. Declined items are excluded. This agreement governs all other matters.

The agreement takes effect when VGDev LLC countersigns the contract after the client signs both the proposal and the contract. Before then, either party may withdraw by written notice.

2. Project Responsibilities
VGDev LLC will perform the agreed work with reasonable care. The client will provide accurate content, permissions, access and timely feedback. Delivery dates are estimates unless expressly guaranteed in writing. Delays in client input may affect delivery. Both parties must agree in writing to any changes in scope, timing or price before additional work begins.

3. Fees and Payments
Invoices are payable by the due date shown on each invoice unless the approved proposal specifies a different deadline. VGDev LLC may wait for payment before scheduling work. Recurring services renew at the rates and intervals in the approved proposal until they end under Section 4 or 5. Applicable taxes and third-party costs must be disclosed and approved. The client should promptly report disputed charges and pay undisputed amounts when due.

All payments to VGDev LLC are final and non-refundable, including deposits, advance payments, one-time charges and recurring fees for unused or partial periods. Exceptions apply only when expressly stated in this agreement, the approved proposal or a written amendment accepted by both parties, or when required by law. This policy applies regardless of which party ends the engagement.

Autopay is optional and requires separate authorization. Signing this agreement does not authorize automatic withdrawals. The client may revoke autopay without canceling the service. Revoking autopay does not discharge amounts owed.

4. Client Cancellation
To cancel a recurring service or end the entire engagement for convenience, the client must give VGDev LLC at least 30 calendar days’ written notice under Section 9. The notice must identify the services to be canceled. Cancellation takes effect 30 calendar days after VGDev LLC receives the notice, or on a later date the client requests.

For each canceled service, the client owes the full fee for the billing cycle in progress when notice is received, less any amount already paid. For each additional cycle that starts in the 30 calendar days immediately before cancellation takes effect, VGDev LLC may require the full renewal fee without proration, even if that cycle extends beyond the cancellation date. If the client gives notice early, cycles starting before that final window are billed as usual.

5. Suspension and Termination
If an undisputed amount remains unpaid after its due date, VGDev LLC may immediately suspend or terminate any or all services by written notice. This may include taking a hosted website offline or disabling access to hosted tools. VGDev LLC may also suspend services immediately to address unlawful use or an urgent security risk.

Suspension keeps the service agreement in effect. During suspension for nonpayment, VGDev LLC may continue to bill monthly and other recurring fees at the approved rates and intervals. The client remains responsible for those fees and may cancel under Section 4.

VGDev LLC may end the engagement for convenience by written notice stating the effective date. For a material breach other than nonpayment, the affected party may terminate by written notice identifying the breach. The client cancellation period in Section 4 does not delay termination under this section. Any notice or opportunity to cure required by law still applies.

Whether a service ends by cancellation or termination, no renewal fee is due for a cycle beginning on or after its effective end date, even if invoiced in advance. The client remains responsible for fees already incurred, including work performed, applicable fees under Section 4 and approved noncancelable costs. VGDev LLC will credit all amounts already paid toward those charges. The refund policy in Section 3 applies.

6. Handoff, Ownership and Third Parties
When the engagement ends, VGDev LLC will return client-owned materials and provide completed deliverables the client has paid for. The parties will coordinate a reasonable hosting handoff. VGDev LLC need not keep suspended or ended services online during the handoff.

The client retains its content, confirms it has the necessary rights and authorizes VGDev LLC to use it for this project. After full payment, VGDev LLC assigns its copyright in final custom deliverables created specifically for the client. This excludes pre-existing tools, reusable code, methods and third-party materials. VGDev LLC grants the client a perpetual, nonexclusive license to use and maintain included VGDev LLC tools as part of those deliverables. Third-party services and assets remain subject to their providers’ terms.

7. Confidentiality and Security
Each party will protect the other’s nonpublic information with reasonable safeguards and use it only for this engagement. Disclosure is limited to personnel and providers who need the information and are bound by confidentiality, or as required by law. These duties continue after termination. Each party will promptly notify the other of known unauthorized access affecting the project. The client must not supply regulated or sensitive personal data without separate written safeguards.

8. Service and Liability Limits
Maintenance, backups, security monitoring and hosting apply only when included in the approved scope. VGDev LLC cannot guarantee uninterrupted third-party services, search rankings, traffic, revenue or complete immunity from attacks. Neither party is responsible for delays beyond its reasonable control if it promptly gives notice and takes reasonable steps to resume performance.

To the extent permitted by law, neither party is liable for indirect, incidental, special or consequential damages or lost profits. VGDev LLC’s aggregate liability for claims arising from this engagement is limited to the fees paid or payable under the approved proposal during the 12 months preceding the event giving rise to the claim. These limits do not apply to fraud, gross negligence, intentional misconduct or liability that cannot lawfully be limited. They do not affect the client’s payment obligations or any refund due under Section 3.

9. Notices and Disputes
Send written notices by email to the other party’s project contact or through the siteYeti support conversation. Notice is given when received.

A party raising a dispute must describe the issue and the remedy requested. The parties will try in good faith to resolve it directly. They may agree to mediation and share the mediator’s fees equally. If the dispute remains unresolved, either party may seek relief in a court with jurisdiction. Either party may seek urgent relief or file a claim to preserve a deadline at any time.

10. General Terms and Signatures
The parties are independent contractors. This agreement and the approved proposal form the entire agreement for this work. Amendments require written acceptance by both parties. Rights that cannot be waived under applicable law take precedence. If a provision is unenforceable, the remaining terms continue.

Each signer confirms authority to bind the named party and agrees to electronic signatures and records for this transaction. Each party may print or save a copy. Contact siteYeti before signing to request a paper process.`};

export function templates(data){
  const list=data.contractTemplates||[];
  return [list.find(t=>t.id==="default")||standard,...list.filter(t=>t.id!=="default")];
}
export function terms({id,templateId=id,title,body}){
  const copy={templateId,title:title.trim(),body:body.trim()};
  if(!copy.title||!copy.body||copy.title.length>120||copy.body.length>30000)
    throw Error("Enter a contract title and up to 30,000 characters of terms.");
  return copy;
}
export function contractLibrary({data,btn,escapeText:h}){
  const cards=templates(data).map(t=>{
    const parts=agreementParts(t.body);
    const count=parts.filter(part=>part.heading).length;
    const words=t.body.trim().split(/\s+/).length;
    const meta=count?count+(count===1?" section":" sections"):words+(words===1?" word":" words");
    const badge=t.id==="default"?'<span class="tag">Default</span>':'<span class="tag custom">Custom</span>';
    return '<article class="offer-tile contract-tile template-tile" aria-label="'+h(t.title)+'">'+
      documentBanner("Template","VGDev LLC",h)+
      '<div class="offer-meta">'+badge+'<small>'+meta+'</small></div>'+
      '<div class="contract-excerpt"><h4 title="'+h(t.title)+'">'+h(t.title)+'</h4><p>'+h(parts[0].body.slice(0,230))+'</p></div>'+
      '<div class="invoice-actions">'+btn("Preview","contract-preview",t.id,"primary")+btn("Edit","contract-edit",t.id)+
      btn("Duplicate","contract-copy",t.id)+'</div></article>';
  }).join("");
  return '<section class="offer-group contract-library"><h2>Contract Templates</h2><div class="offer-grid">'+cards+'</div></section>';
}
export function templateSheet(h,template,offer){
  return agreementSheet(h,{title:template.title.trim()||"Untitled Agreement",body:template.body.trim()||"Your contract terms will appear here."},{
    number:offer?.number,client:offer?.client,status:offer?"Proposal Preview":"Template Preview",
    signing:'<div class="template-signatures"><span>Client Signature</span><span>VGDev LLC Signature</span></div>'
  });
}

export function previewTemplate(ctx,template,offer){
  const editing=!offer&&!template.id;
  const dialog=document.createElement("dialog");
  dialog.className="contract-dialog template-view";
  dialog.setAttribute("aria-label","Contract Preview");
  dialog.innerHTML='<div class="signed-actions"><button autofocus>'+(editing?"Back to Editor":"Close")+'</button>'+
    (template.id?'<button class="primary">Edit Template</button>':"")+'</div>'+templateSheet(ctx.escapeText,template,offer);
  dialog.querySelector("button").onclick=()=>dialog.close();
  if(template.id)dialog.querySelector(".primary").onclick=()=>{
    dialog.close();
    editTemplate(ctx,"contract-edit",template.id);
  };
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}

export function editTemplate(ctx,action,id){
  const {db,data,uid,toast}=ctx;
  const source=templates(data).find(t=>t.id===id);
  if(action==="contract-preview")return previewTemplate(ctx,source);
  const editing=action==="contract-edit";
  const ref=doc(db,"contractTemplates",editing?id:crypto.randomUUID());
  const dialog=document.createElement("dialog");
  dialog.className="contract-dialog template-editor";
  dialog.setAttribute("aria-labelledby","template-heading");
  dialog.innerHTML='<form>'+documentBanner("Template","VGDev LLC",ctx.escapeText)+'<h2 id="template-heading">'+(editing?"Edit Template":"New Template")+'</h2>'+
    '<label>Contract Title<input name="title" required maxlength="120" placeholder="Maintenance agreement"></label>'+
    '<label>Contract Terms<textarea name="body" required maxlength="30000" placeholder="Enter the terms for this agreement"></textarea></label>'+
    '<small>Start each section with a numbered heading, then put its text on the next line. Leave a blank line between sections.</small>'+
    '<small>All admins share this template. Saved proposals keep their original terms.</small>'+
    (editing&&id==="default"?'<small>Have counsel review this default agreement before use.</small>':"")+
    '<p class="danger" role="alert"></p><div class="tools"><button type="button">Cancel</button><button type="button" class="expand-preview">Preview</button><button class="primary">Save Template</button></div></form>'+
    '<div class="template-paper" aria-label="Live Contract Preview" tabindex="0"></div>';
  const form=dialog.querySelector("form");
  if(source){
    form.elements.title.value=(editing?source.title:source.title+" copy").slice(0,120);
    form.elements.body.value=source.body;
  }
  const draft=()=>({title:form.elements.title.value,body:form.elements.body.value});
  const paper=dialog.querySelector(".template-paper");
  function refresh(){paper.innerHTML=templateSheet(ctx.escapeText,draft());}
  form.oninput=refresh;
  refresh();
  form.querySelector("button").onclick=()=>dialog.close();
  form.querySelector(".expand-preview").onclick=()=>previewTemplate(ctx,draft());
  dialog.onclose=()=>dialog.remove();
  form.onsubmit=async e=>{
    e.preventDefault();
    const save=form.querySelector(".primary");
    save.disabled=true;
    try{
      const {title,body}=terms(Object.fromEntries(new FormData(form)));
      const revision=editing?source.revision:0;
      await runTransaction(db,async tx=>{
        const existing=(await tx.get(ref)).data();
        if((existing?.revision||0)!==revision)throw Error("Another admin changed this contract. Reopen it to review the latest version.");
        tx.set(ref,{title,body,revision:revision+1,updated:serverTimestamp(),by:uid});
      });
      dialog.close();
      toast("Contract saved");
    }catch(error){form.querySelector('[role="alert"]').textContent=error.message;save.disabled=false;}
  };
  document.body.append(dialog);
  dialog.showModal();
}
