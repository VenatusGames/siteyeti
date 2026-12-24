// The only permitted sender. The request also addresses this mailbox explicitly.
export const sender="vgdevmail@gmail.com";
const site="https://siteyeti.dev/";
export const targets={
  contact:[site+"#contact","Contact siteYeti"],
  services:[site+"#services","Services"],
  work:[site+"#our-work","Portfolio"],
  reply:["mailto:"+sender,"Email reply"],
  none:["","No button"]
};
export const defaults=[
  {id:"intro",title:"Studio introduction",subject:"A website and tools for {{company}}",heading:"What can we build for you?",
   body:"Hi {{name}},\n\nWe’re siteYeti. We build custom websites and tools for teams that want to spend less time on routine work.\n\nFor {{company}}, that could mean a mobile-friendly site where customers can request a quote, or a dashboard that puts every request, deadline and follow-up in one place.\n\nWhat’s one task you’d like to make easier? Reply with a quick example and we’ll talk through what we could build.",
   cta:"See what we build",action:"services"},
  {id:"site",title:"Custom websites",subject:"A custom website for {{company}}",heading:"Make it easy for customers to get in touch",
   body:"Hi {{name}},\n\nWhen someone visits your website on their phone, can they find what they need and book a service in a few taps?\n\nWe design fast, accessible websites around your brand. We can add booking and quote forms, organize your services, and give you a simple way to make updates.\n\nIf you have a current site, send us the link and tell us what you’d like visitors to do first.",
   cta:"Explore our work",action:"work"},
  {id:"tools",title:"Workflow tools",subject:"Less manual work for {{company}}",heading:"Which task keeps slowing your team down?",
   body:"Hi {{name}},\n\nIf your team copies details from forms into spreadsheets, sends reminders by hand or has to chase approvals, we can help.\n\nWe build custom forms, dashboards and reporting tools that fit the way you work. A request can go straight to the right person, with a clear deadline and a reminder when it’s due.\n\nTell us how one request moves through your team today. We can start there.",
   cta:"Talk through a workflow",action:"contact"},
  {id:"follow",title:"Consultation follow-up",subject:"Next steps for {{company}}",heading:"Thanks for the conversation",
   body:"Hi {{name}},\n\nThanks for sharing how things work at {{company}}. We’d love to help turn your ideas into a working prototype.\n\nCould you reply with the features you need first, your ideal launch date and any examples you like? We’ll use those details to put together a proposal with clear pricing and optional extras.",
   cta:"Reply to siteYeti",action:"reply"}
].map(t=>({...t,signature:"The siteYeti team"}));

const escape=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const paragraphs=s=>escape(s).replace(/\r?\n/g,"<br>");
const encode=s=>{
  const bytes=new TextEncoder().encode(s);
  let binary="";
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
};
const wrap=s=>s.match(/.{1,76}/g).join("\r\n");
function subjectHeader(s){
  const words=[];
  let chunk="";
  for(const c of s){
    if(encode(chunk+c).length>60){words.push(chunk);chunk="";}
    chunk+=c;
  }
  return [...words,chunk].map(w=>"=?UTF-8?B?"+encode(w)+"?=").join("\r\n ");
}
export function personalize(draft){
  const fields={name:draft.name.trim()||"there",company:draft.company.trim()||"your business"};
  const fill=s=>s.replace(/{{\s*(name|company)\s*}}/gi,(_,k)=>fields[k.toLowerCase()]).trim();
  const {subject,heading,body,cta,signature}=draft;
  return {to:draft.to.trim(),subject:fill(subject),heading:fill(heading),body:fill(body),
    signature:fill(signature),cta:fill(cta),url:targets[draft.action][0]};
}
export function validate(m){
  if(m.to.length>254 || !/^[a-z0-9_+%-]+(?:[.][a-z0-9_+%-]+)*@[a-z0-9-]+(?:[.][a-z0-9-]+)+$/i.test(m.to))
    throw Error("Enter one recipient email address.");
  if(!m.subject || m.subject.length>300 || /[\x00-\x1F\x7F]/.test(m.subject))throw Error("Check the subject line. Keep it to one line under 300 characters.");
  if(!m.body||!m.signature||!m.heading||(m.url&&!m.cta))throw Error("Complete the email before sending.");
  if(!Object.values(targets).some(([url])=>url===m.url))throw Error("Choose a valid button destination.");
}
export function emailHTML(m,logo){
  const button=m.url?'<tr><td style="padding:0 7% 28px"><a href="'+m.url+'" style="display:inline-block;background:#096db9;border:1px solid #096db9;border-radius:10px;padding:13px 22px;color:#fff;text-decoration:none;font-size:15px;font-weight:bold">'+escape(m.cta)+'</a></td></tr>':"";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:590px;margin:auto;background:#ffffff;border-radius:16px;border:1px solid #d8e6ee;font:16px Arial,sans-serif;color:#193b53;overflow-wrap:anywhere">
<tr><td style="padding:0 7%;background:#e3f5ff;border-radius:16px 16px 0 0;border-bottom:3px solid #9ad8f4">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font:bold 30px Arial,sans-serif;letter-spacing:-1.6px;color:#10344d">site<span style="color:#0d76bd">Yeti</span></td><td align="right" style="padding:14px 0"><img width="72" height="72" alt="" style="display:block;width:72px;height:72px;border-radius:50%" src="${logo}"></td></tr></table></td></tr>
<tr><td style="padding:28px 7% 14px;color:#10344d;font:bold 25px/1.22 Arial,sans-serif;letter-spacing:-.5px">${escape(m.heading)}</td></tr>
<tr><td style="padding:0 7% 24px;font:15px/1.6 Arial,sans-serif">${paragraphs(m.body)}</td></tr>
${button}
<tr><td style="padding:0 7% 26px;font:600 15px/1.5 Arial,sans-serif">${paragraphs(m.signature)}</td></tr>
<tr><td style="padding:18px 7%;background:#f3f9fd;border-radius:0 0 16px 16px;font:13px/1.7 Arial,sans-serif"><a href="${site}" style="color:#176399;text-decoration:none;font-weight:bold">siteyeti.dev</a> &nbsp; · &nbsp; <a href="mailto:${sender}" style="color:#375d75;text-decoration:none">${sender}</a></td></tr>
</table>`;
}

export function rawMessage(m,png){
  validate(m);
  const related="related_"+crypto.randomUUID(),alt="alt_"+crypto.randomUUID();
  const cid="mascot-"+crypto.randomUUID()+"@siteyeti.dev";
  const plain=[m.heading,m.body,m.url?m.cta+" — "+m.url:"",m.signature,site+" · "+sender].filter(Boolean).join("\n\n");
  const html='<!doctype html><html lang="en"><body style="margin:0;padding:16px 8px;background:#edf6fb">'+emailHTML(m,"cid:"+cid)+'</body></html>';
  const mime=[
    "From: siteYeti <"+sender+">","Reply-To: "+sender,"To: "+m.to,"Subject: "+subjectHeader(m.subject),
    "MIME-Version: 1.0",'Content-Type: multipart/related; boundary="'+related+'"',"",
    "--"+related,'Content-Type: multipart/alternative; boundary="'+alt+'"',"",
    "--"+alt,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",wrap(encode(plain)),
    "--"+alt,"Content-Type: text/html; charset=UTF-8","Content-Transfer-Encoding: base64","",wrap(encode(html)),
    "--"+alt+"--","","--"+related,'Content-Type: image/png; name="siteyeti.png"',"Content-ID: <"+cid+">",
    "Content-Disposition: inline","Content-Transfer-Encoding: base64","",wrap(png.split(",")[1]),"--"+related+"--",""
  ].join("\r\n");
  return encode(mime).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}

export async function deliver(message,logo,account,sendRequest=fetch){
  if(account.email!==sender||!account.verified||!account.token)
    throw Error("Choose "+sender+" in Google to send. Nothing was sent.");
  const raw=rawMessage(message,logo);
  const result=await sendRequest("https://gmail.googleapis.com/gmail/v1/users/"+encodeURIComponent(sender)+"/messages/send",{
    method:"POST",headers:{Authorization:"Bearer "+account.token,"Content-Type":"application/json"},
    body:JSON.stringify({raw}),signal:AbortSignal.timeout(30000)
  });
  if(result.status===401||result.status===403)throw Error("Gmail denied the send. Check the Gmail API and Google send permission for "+sender+".");
  if(result.status===429)throw Error("Gmail’s sending limit was reached. Try again later.");
  const id=result.ok&&(await result.json()).id;
  if(!id)throw Error("Gmail did not confirm delivery. Check Sent before trying again.");
  return id;
}
