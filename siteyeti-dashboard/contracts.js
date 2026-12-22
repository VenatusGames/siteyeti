import {doc,runTransaction,serverTimestamp} from "firebase/firestore";

const standard={id:"default",revision:0,title:"Web services agreement",body:`1. Parties and scope
VGDev LLC, operating as siteYeti, and the client named in the attached proposal agree to the approved items, prices, billing periods and project notes. Declined items are excluded. The proposal controls scope and price. This agreement controls other terms and takes effect when VGDev LLC countersigns. Either party may withdraw before that point by written notice.

2. Project responsibilities
VGDev LLC will perform the agreed work with reasonable care. The client will supply accurate content, permissions, access and timely feedback, and will review deliverables promptly. Dates are estimates unless expressly guaranteed in writing. Delayed feedback or access may shift delivery. Changes to scope, timing or cost require written agreement before extra work begins.

3. Fees and recurring services
The initial invoice is due within 14 days of issue unless the approved proposal says otherwise. Work may be scheduled after payment. Recurring services renew at the approved price and interval until cancelled by written notice before the next renewal. Cancellation stops future renewals. This agreement does not authorize automatic withdrawals. Applicable taxes and third-party costs require disclosure and approval. The client should promptly identify disputed charges and pay undisputed amounts when due.

4. Suspension and termination
Either party, including VGDev LLC, may end the engagement for convenience on 14 days’ written notice, or for material breach left uncured for 10 days after written notice. VGDev LLC may suspend work for overdue undisputed payments after notice, or immediately to address unlawful use or an urgent security risk. On termination the client pays for work performed through the end date and approved noncancelable costs. VGDev LLC will refund unused advances after deducting those sums and provide paid deliverables and client-owned materials. The parties will coordinate a reasonable handoff before ending hosting.

5. Ownership and third parties
The client retains its content and grants VGDev LLC permission to use it for this project. The client confirms it has the necessary rights. After full payment, VGDev LLC assigns its copyright in final custom deliverables created specifically for the client, excluding pre-existing tools, reusable code, methods and third-party materials. VGDev LLC grants the client a perpetual, nonexclusive license to use and maintain included VGDev LLC tools as part of those deliverables. Third-party services and assets remain subject to their providers’ terms.

6. Confidentiality and security
Each party will protect the other’s nonpublic information with reasonable safeguards, use it only for this engagement and share it only as needed with personnel and providers bound by confidentiality, or as legally required. These duties continue after termination. Each party will promptly notify the other of known unauthorized access affecting the project. Do not supply regulated or sensitive personal data without separate written safeguards.

7. Service limits
Maintenance, backups, security monitoring and hosting apply only when included in the approved scope. VGDev LLC cannot guarantee uninterrupted third-party services, search rankings, traffic, revenue or complete immunity from attacks. Neither party is responsible for delays beyond its reasonable control if it promptly gives notice and takes reasonable steps to resume performance.

8. Limitation of liability
To the extent permitted by law, neither party is liable for indirect, incidental, special or consequential damages or lost profits. VGDev LLC’s aggregate liability for claims arising from this engagement is limited to the fees paid or payable under the approved proposal during the 12 months preceding the event giving rise to the claim. These limits do not apply to fraud, gross negligence, intentional misconduct or any liability that cannot lawfully be limited. Payment and refund obligations remain in effect.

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
  return '<section class="panel contract-library"><h2>Contract templates</h2>'+
    '<p>Every new proposal starts with the default agreement. Changes here apply to future selections. Saved proposals keep their own copy.</p>'+
    templates(data).map(t=>'<div class="row"><div><strong>'+h(t.title)+'</strong> '+
      (t.id==="default"?'<span class="tag open">Default</span>':'')+
      '<small>'+h(t.body.slice(0,105))+(t.body.length>105?"…":"")+'</small></div><div class="tools">'+
      btn("Edit","contract-edit",t.id)+btn("Duplicate","contract-copy",t.id)+'</div></div>').join("")+
    '<small>Have counsel review the starter agreement for your clients and jurisdiction before use.</small></section>';
}
export function editTemplate({db,data,uid,toast},action,id){
  const source=templates(data).find(t=>t.id===id);
  const editing=action==="contract-edit";
  const ref=doc(db,"contractTemplates",editing?id:crypto.randomUUID());
  const dialog=document.createElement("dialog");
  dialog.className="contract-dialog";
  dialog.innerHTML='<form><h2>'+(editing?"Edit contract":"New contract")+'</h2>'+
    '<label>Contract title<input name="title" required maxlength="120" placeholder="Maintenance agreement"></label>'+
    '<label>Contract terms<textarea name="body" required maxlength="30000" placeholder="Enter the terms for this agreement"></textarea></label>'+
    '<small>This template is shared with all admins. Saved proposals stay unchanged.</small>'+
    '<p class="danger" role="alert"></p><div class="tools"><button type="button">Cancel</button><button class="primary">Save contract</button></div></form>';
  const form=dialog.querySelector("form");
  if(source){
    form.elements.title.value=(editing?source.title:source.title+" copy").slice(0,120);
    form.elements.body.value=source.body;
  }
  form.querySelector("button").onclick=()=>dialog.close();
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
