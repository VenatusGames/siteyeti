import test from "node:test";
import assert from "node:assert/strict";
import {defaults,personalize,validate,deliver,emailHTML,sender} from "./mail-format.js";
const input={...defaults[0],name:"Zoë",company:"A&B <script>",to:"sample@example.com"};
const message=personalize(input);
const png="data:image/png;base64,SGVsbG8=";
test("Single address only and escaped text",()=>{
  for(const to of ["one@example.com,two@example.com","one@example.com\r\nBcc: someone@example.com","bad-email",""]){
    assert.throws(()=>validate({...message,to}));
  }
  assert.throws(()=>validate({...message,subject:"hi\r\nX-Extra: test"}));
  assert.match(emailHTML(message,png),/A&amp;B &lt;script&gt;/);
  assert.match(message.body,/Zoë/);
  for(const t of defaults)validate(personalize({...input,...t}));
});
test("Require verified vgdevmail account before transport",async()=>{
  for(const account of [{email:"other@example.com",verified:true,token:"mock"},{email:sender,verified:false,token:"mock"},{email:sender,verified:true}]){
    let called=false;
    await assert.rejects(deliver(message,png,account,()=>{called=true;}));
    assert.equal(called,false);
  }
});
test("Gmail payload uses only the selected recipient and locked sender",async()=>{
  let sent=0;
  const accepted=await deliver(message,png,{email:sender,verified:true,token:"mock"},async(url,options)=>{
    sent++;
    assert.equal(url,"https://gmail.googleapis.com/gmail/v1/users/vgdevmail%40gmail.com/messages/send");
    const mime=Buffer.from(JSON.parse(options.body).raw,"base64url").toString();
    assert.match(mime,/From: siteYeti <vgdevmail@gmail.com>/);
    assert.match(mime,/To: sample@example.com\r\n/);
    assert.doesNotMatch(mime,/\r\n(Bcc|Cc):/i);
    assert.match(mime,/Content-Type: text\/plain/);
    assert.match(mime,/Content-Type: text\/html/);
    assert.match(mime,/Content-ID: <mascot-/);
    return {ok:true,status:200,json:async()=>({id:"mock"})};
  });
  assert.equal(sent,1);
  assert.equal(accepted,"mock");
  await assert.rejects(deliver(message,png,{email:sender,verified:true,token:"mock"},async()=>({ok:true,json:async()=>({})})),/did not confirm/);
  await assert.rejects(deliver(message,png,{email:sender,verified:true,token:"mock"},async()=>({status:403,ok:false})),/denied/);
});
