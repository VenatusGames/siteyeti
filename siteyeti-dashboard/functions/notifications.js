// Only changes visible to a portal client belong here. Firestore rules enforce
// staff authorship of chat replies, publishing, payments and studio signatures.
export function describeChange(kind, before, after) {
  if (kind === "messages") {
    if (!after?.staff || !after.body?.trim()) return;
    return {title:"New reply from siteYeti", body:after.body, action:"Open conversation"};
  }
  const visible = row => {
    if (!row?.clientId) return false;
    if (kind === "invoices") return ["open","paid"].includes(row.state);
    if (kind === "proposals") return row.active && ["sent","accepted","converted","declined"].includes(row.state);
    return kind === "sites" && row.active;
  };
  const wasVisible = visible(before);
  if (!visible(after)) {
    if (!wasVisible || (after && after.clientId !== before.clientId)) return;
    const noun = {invoices:"invoice",proposals:"proposal",sites:"site or tool"}[kind];
    return {title:"Portal update", body:"A previously shared "+noun+" is no longer available in your portal.", action:"Open portal"};
  }

  const newlyShared = !wasVisible || before.clientId !== after.clientId;
  if (kind === "invoices") {
    const notice = title => ({title, body:"Open your client portal to see the latest invoice details.", action:"View invoices"});
    if(after.settlement?.status!==before?.settlement?.status){
      const title={failed:"Payment failed",void:"Invoice waived",processing:"Payment processing",refunded:"Refund recorded",disputed:"Payment disputed"}[after.settlement?.status];
      if(title)return notice(title);
    }
    if (after.state === "paid" && (newlyShared || before.state !== "paid")) return {
      title:"Invoice marked paid",body:"We recorded your payment. Download your receipt from Payment History in Billing.",action:"Open billing",destination:"billing"
    };
    if (newlyShared) return notice("New invoice ready for review");
    if (before.state === "paid" && after.state === "open") return notice("Invoice reopened");
    if (!before.studioSignature && after.studioSignature) return notice("siteYeti signed your invoice");
    if (before.snapshot !== after.snapshot) return notice("Invoice updated");
  }
  if (kind === "proposals" && (newlyShared || before.snapshot !== after.snapshot)) {
    return {title:newlyShared?"Proposal ready for review":"Proposal updated",
      body:"Visit your portal to review the proposal and your options.", action:"View proposals"};
  }
  if (kind === "sites" && (newlyShared || ["url","kind","label"].some(key=>before[key] !== after[key]))) {
    return {title:newlyShared?"New site or tool in your portal":"Your site or tool was updated",
      body:"See the latest links for your project in your portal.", action:"View sites and tools"};
  }
}

const escape = value => value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");

export function makeEmail({kind,clientId,notice,to}) {
  const portal = "https://siteyeti.dev/portal/#client/"+clientId;
  const url = portal+"/"+(notice.destination||kind);
  const settings = portal+"/settings";
  return {
    from:"siteYeti <notifications@siteyeti.dev>", reply_to:"vgdevmail@gmail.com",
    to:[to], subject:"siteYeti · "+notice.title,
    text:[notice.title,notice.body,notice.action+"\n"+url,"Manage email notifications\n"+settings].join("\n\n"),
    html:`<div style="max-width:550px;margin:auto;border:1px solid #d8e6ee;border-radius:18px;color:#123248;font:16px/1.6 Arial,sans-serif">
      <div style="padding:18px 7%;background:#e3f5ff;border-radius:18px 18px 0 0;font-size:28px;font-weight:bold">site<span style="color:#0871c5">Yeti</span></div>
      <div style="padding:24px 7%"><h1 style="font-size:23px;margin:0">${escape(notice.title)}</h1>
      <p style="overflow-wrap:anywhere">${escape(notice.body).replace(/\r?\n/g,"<br>")}</p>
      <a href="${url}" style="display:inline-block;padding:11px 17px;background:#096db9;color:white;border-radius:12px;text-decoration:none;font-weight:bold">${notice.action}</a></div>
      <div style="border-top:1px solid #d8e6ee;padding:16px 7%;font-size:13px"><a style="color:#195b8a" href="${settings}">Manage email notifications</a></div>
    </div>`
  };
}

// Use the current profile, never an address typed on an invoice or message.
export async function processChange({kind,clientId,before,after,eventId,time}, {load,send}) {
  const notice = describeChange(kind,before,after);
  if (!notice || !/^[A-Za-z0-9]{20}$/.test(clientId || "")) return;
  // Resend remembers idempotency keys for 24 hours. Ignore stale retries.
  if (!Number.isFinite(time) || Date.now()-time >= 23*3600000) return;
  const {client,preference,room,current} = await load(clientId);
  if (!client?.active || !client.email || client.email.length>254 ||
      !/^[a-z0-9_+.%'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(client.email)) return;
  if (preference && (preference.emailEnabled !== true || preference.updated.toMillis() > time)) return;
  // Do not deliver a queued event to a reassigned or newly re-enabled account.
  if (client.updated?.toMillis() > time) return;
  if (kind === "messages") {
    if (!room?.active || room.clientId !== clientId || room.email !== client.email || !current) return;
  } else if (after) {
    if (!current || current.clientId !== clientId || current.active !== after.active ||
        current.state !== after.state || current.revision !== after.revision) return;
  } else if (current) return;
  await send(makeEmail({kind,clientId,notice,to:client.email}), "portal/"+kind+"/"+eventId);
}

export async function sendEmail(email,key,apiKey,transport=fetch) {
  const response = await transport("https://api.resend.com/emails",{
    method:"POST",signal:AbortSignal.timeout(15000),
    headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json","Idempotency-Key":key},
    body:JSON.stringify(email)
  });
  if (!response.ok) {
    // Never log provider response bodies, email addresses, or message content.
    if (response.status >= 500 || [408,409,429].includes(response.status)) throw Error("Resend temporary failure "+response.status);
    console.error("Notification rejected by Resend",response.status);
    return false;
  }
  return true;
}
