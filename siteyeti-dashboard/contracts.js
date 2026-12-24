import {doc,runTransaction,serverTimestamp} from "firebase/firestore";
import {documentBanner,agreementSheet,agreementParts} from "./document-cards.js";

const standard={id:"default",revision:0,title:"Web services agreement",body:`1. Parties and scope
VGDev LLC, operating as siteYeti, and the client named in the attached proposal agree to the approved items, prices, billing periods and project notes. Declined items are excluded. The proposal controls scope and price. This agreement controls other terms and takes effect when VGDev LLC countersigns. Either party may withdraw before that point by written notice.

2. Project responsibilities
VGDev LLC will perform the agreed work with reasonable care. The client will supply accurate content, permissions, access and timely feedback, and will review deliverables promptly. Dates are estimates unless expressly guaranteed in writing. Delayed feedback or access may shift delivery. Changes to scope, timing or cost require written agreement before extra work begins.

3. Fees, cancellation and non-refundable payments
All payments to VGDev LLC are final and non-refundable under any circumstances unless this agreement, the approved proposal or a written amendment accepted by both parties expressly states otherwise, or applicable law requires a refund. This policy covers deposits, advance payments, one-time charges and recurring fees, including payments for unused services or partial billing periods.

The initial invoice is due within 14 days of issue unless the approved proposal says otherwise. Work may be scheduled after payment. Recurring services renew at the price and interval stated in the approved proposal, subject to the cancellation terms below. Applicable taxes and third-party costs require disclosure and approval. The client should promptly identify disputed charges and pay undisputed amounts when due.

To cancel any recurring service or end the entire engagement for convenience, the client must give VGDev LLC at least 30 calendar days’ written notice under Section 9. Cancellation takes effect 30 calendar days after VGDev LLC receives the notice or on a later date specified by the client.

The client owes the full unpaid balance for the billing cycle in progress when VGDev LLC receives the notice. For each additional billing cycle that begins during the 30-day notice period and before cancellation takes effect, VGDev LLC may, at its discretion, require the client to pay the full fee for that cycle at the approved rate, even if the cycle extends beyond the cancellation date. These fees are not prorated. VGDev LLC will credit amounts already paid for each cycle. No renewal fee is due for a cycle beginning on or after the effective cancellation date.

This agreement does not authorize automatic withdrawals. The client may revoke autopay separately. Revoking autopay does not cancel a service or discharge amounts owed. Any cancellation, refund or payment rights required by applicable law take precedence over these terms.

4. Suspension and termination
If any undisputed amount remains unpaid after its due date, VGDev LLC may, by written notice under Section 9, immediately suspend or terminate any or all services under this agreement, including by taking a hosted website offline or disabling access to hosted tools. VGDev LLC need not suspend service before terminating it. Any notice or opportunity to cure required by applicable law still applies.

Suspension does not cancel a service or pause its billing cycle. During suspension for nonpayment, VGDev LLC may continue to invoice the client for monthly and other recurring fees at the rates and intervals in the approved proposal. The client remains responsible for those fees and may cancel under Section 3. No new recurring fees accrue for a service after its cancellation or termination takes effect.

The client may end the engagement for convenience under Section 3. VGDev LLC may end the engagement for convenience on 14 days’ written notice. For a material breach other than nonpayment, either party may terminate the engagement if the breach remains uncured 10 days after written notice. These notice periods do not apply to suspension or termination for nonpayment. VGDev LLC may also suspend services immediately to address unlawful use or an urgent security risk.

On termination, the client remains liable for all unpaid fees accrued through the effective date, including fees for work performed and recurring fees billed during suspension. The client also owes any approved noncancelable costs. VGDev LLC will credit all payments already made. The non-refundable payment policy in Section 3 applies regardless of which party ends the engagement. VGDev LLC will provide paid deliverables and return client-owned materials. The parties will coordinate a reasonable hosting handoff. VGDev LLC need not keep a suspended or terminated service online during the handoff.

5. Ownership and third parties
The client retains its content and grants VGDev LLC permission to use it for this project. The client confirms it has the necessary rights. After full payment, VGDev LLC assigns its copyright in final custom deliverables created specifically for the client, excluding pre-existing tools, reusable code, methods and third-party materials. VGDev LLC grants the client a perpetual, nonexclusive license to use and maintain included VGDev LLC tools as part of those deliverables. Third-party services and assets remain subject to their providers’ terms.

6. Confidentiality and security
Each party will protect the other’s nonpublic information with reasonable safeguards, use it only for this engagement and share it only as needed with personnel and providers bound by confidentiality, or as legally required. These duties continue after termination. Each party will promptly notify the other of known unauthorized access affecting the project. Do not supply regulated or sensitive personal data without separate written safeguards.

7. Service limits
Maintenance, backups, security monitoring and hosting apply only when included in the approved scope. VGDev LLC cannot guarantee uninterrupted third-party services, search rankings, traffic, revenue or complete immunity from attacks. Neither party is responsible for delays beyond its reasonable control if it promptly gives notice and takes reasonable steps to resume performance.

8. Limitation of liability
To the extent permitted by law, neither party is liable for indirect, incidental, special or consequential damages or lost profits. VGDev LLC’s aggregate liability for claims arising from this engagement is limited to the fees paid or payable under the approved proposal during the 12 months preceding the event giving rise to the claim. These limits do not apply to fraud, gross negligence, intentional misconduct or any liability that cannot lawfully be limited. These limits do not affect the client’s payment obligations or any refund due under Section 3.

9. Notices and disputes
Send written notices by email to the other party’s project contact or through the siteYeti support conversation. Describe any dispute and the requested remedy. Representatives will try in good faith to resolve it within 30 days of notice. They may agree to mediation and share the mediator’s fees equally. Either party may then pursue remedies in a court with jurisdiction. This process does not prevent urgent relief or filings needed to preserve a deadline.

10. General terms and signatures
The parties are independent contractors. This agreement and the approved proposal form the entire agreement for this work. Amendments require written acceptance by both parties. If a provision is unenforceable, the remaining terms continue. Each signer confirms authority to bind the named party and agrees to electronic signatures and records for this transaction. Each party may print or save a copy. Contact siteYeti before signing to request a paper process.`};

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
  return agreementSheet(h,{title:template.title.trim()||"Untitled agreement",body:template.body.trim()||"Your contract terms will appear here."},{
    number:offer?.number,client:offer?.client,status:offer?"Proposal preview":"Template preview",
    signing:'<div class="template-signatures"><span>Client signature</span><span>VGDev LLC signature</span></div>'
  });
}

export function previewTemplate(ctx,template,offer){
  const editing=!offer&&!template.id;
  const dialog=document.createElement("dialog");
  dialog.className="contract-dialog template-view";
  dialog.setAttribute("aria-label","Contract preview");
  dialog.innerHTML='<div class="signed-actions"><button autofocus>'+(editing?"Back to editor":"Close")+'</button>'+
    (template.id?'<button class="primary">Edit template</button>':"")+'</div>'+templateSheet(ctx.escapeText,template,offer);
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
    '<label>Contract title<input name="title" required maxlength="120" placeholder="Maintenance agreement"></label>'+
    '<label>Contract terms<textarea name="body" required maxlength="30000" placeholder="Enter the terms for this agreement"></textarea></label>'+
    '<small>Start each section with a numbered heading, then put its text on the next line. Leave a blank line between sections.</small>'+
    '<small>All admins share this template. Saved proposals keep their original terms.</small>'+
    (editing&&id==="default"?'<small>Have counsel review this default agreement before use.</small>':"")+
    '<p class="danger" role="alert"></p><div class="tools"><button type="button">Cancel</button><button type="button" class="expand-preview">Preview</button><button class="primary">Save template</button></div></form>'+
    '<div class="template-paper" aria-label="Live contract preview" tabindex="0"></div>';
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
