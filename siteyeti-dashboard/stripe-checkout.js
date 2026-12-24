import {connectFunctionsEmulator,getFunctions,httpsCallable} from "firebase/functions";
import {onSnapshot,collection} from "firebase/firestore";
import {consentText,methods} from "./functions/test-payment-policy.js";

let client;
export function localPayments(app){
  if(!EMULATOR_TEST||!app.options.projectId.startsWith("demo-")||!["localhost","127.0.0.1"].includes(location.hostname))return;
  if(!client){
    client=getFunctions(app,"us-central1");
    connectFunctionsEmulator(client,"127.0.0.1",5001);
  }
  return {plans:new Map(),call:httpsCallable(client,"stripeSandbox",{timeout:95000})};
}
export function watchTestPlans(ctx,id,subscriptions){
  const session=ctx.testPayments;
  crypto.subtle.digest("SHA-256",new TextEncoder().encode(id+"/"+ctx.uid)).then(buffer=>{
    session.owner=Array.from(new Uint8Array(buffer),n=>n.toString(16).padStart(2,"0")).join("");
    if(ctx.testPayments===session)ctx.render();
  });
  subscriptions.push(onSnapshot(collection(ctx.db,"clients",id,"testAutopay"),snap=>{
    session.plans=new Map(snap.docs.map(d=>[d.id,d.data()]));
    ctx.render();
  },()=>ctx.toast("Unable to check test autopay. Refresh Billing.")));
}

let loading;
async function stripeFor(call){
  const {key}=await call({op:"config"});
  if(!/^pk_test_[a-zA-Z0-9]+$/.test(key))throw Error();
  if(!loading)loading=new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="https://js.stripe.com/endive/stripe.js";
    script.async=true;
    script.onload=resolve;
    script.onerror=()=>{loading=null;reject(Error());};
    document.head.append(script);
  });
  await loading;
  return window.Stripe(key);
}

export function checkout(ctx,row,setup=false){
  const {escapeText:h,price,testPayments:session}=ctx;
  const {clientId,id,revision}=row;
  const entry=setup&&session.plans.get(id);
  const manage=entry&&["active","pending"].includes(entry.status);
  const resume=!setup&&["action","processing"].includes(row.settlement?.status);
  const text=setup&&!manage?consentText(row):"";
  const total=setup?"":price(row.amount,row.invoice.currency);
  const name=setup?row.name:row.invoice.number;
  const dialog=document.createElement("dialog");
  dialog.className="product-dialog billing-dialog stripe-dialog";
  dialog.innerHTML='<div class="split"><h2>'+h(manage?"Manage autopay":setup?"Set up autopay":"Pay invoice")+'</h2><span class="tag">Test only</span></div>'+
    '<div class="billing-hint"><strong>'+h(name)+'</strong> '+h(total)+'</div>'+
    (manage?'<p>'+h(entry.label||"Setup pending")+' · Turning off autopay stops future attempts. A payment already underway can still finish.</p>':
      setup?'<label class="bill-check"><input type="checkbox">'+h(text)+'</label>':
      '<p>Only use Stripe test details. No real money moves. A manual payment does not enroll you in autopay.</p>')+
    '<div class="stripe-element"></div><p role="status" aria-live="polite"></p>'+
    '<div class="tools"><button class="close">Close</button><button class="primary" disabled></button></div>';
  const primary=dialog.querySelector(".primary"),message=dialog.querySelector('[role="status"]');
  if(resume&&row.settlement.status==="action"){
    const cancel=document.createElement("button");
    cancel.textContent="Cancel pending payment";
    cancel.onclick=()=>{
      if(busy||!confirm("Cancel this authentication attempt? Check Billing before starting another payment."))return;
      run(async()=>{
        const r=await call({op:"cancelAction",revision});
        finish(r?.status==="failed"?"Attempt closed. Reopen Billing to retry.":"Check Billing for the latest payment status.");
      });
    };
    primary.before(cancel);
  }
  const box=dialog.querySelector("input");
  const call=async payload=>{
    if(!dialog.open)throw Error();
    const response=await session.call({clientId,id,...payload});
    if(!dialog.open)throw Error();
    return response.data;
  };
  let element,elements,stripe,busy=false;
  dialog.querySelector(".close").onclick=()=>dialog.close();
  dialog.onclose=()=>{element?.destroy();dialog.remove();};
  document.body.append(dialog);
  dialog.showModal();

  const action=(label,fn)=>{
    primary.textContent=label;
    primary.disabled=!!box&&!box.checked;
    primary.onclick=()=>{
      if(!primary.disabled)run(fn);
    };
  };
  const finish=msg=>{
    dialog.close();
    ctx.toast(msg);
  };
  async function run(fn){
    if(busy)return;
    busy=true;
    primary.disabled=true;
    message.textContent="Checking…";
    try{await fn();}
    catch(error){
      message.textContent=error.code==="functions/failed-precondition"?error.message:
        "Could not verify the test payment. Close this window and check Billing before trying again.";
      primary.disabled=true;
    }finally{busy=false;}
  }
  async function check(result){
    if(result.status==="action"){
      if(!result.clientSecret){
        if(!resume||row.settlement.status!=="action")return finish("Reopen this invoice in Billing to review or cancel the pending attempt.");
        primary.hidden=true;
        message.textContent="No supported challenge for this login. The original payer can cancel the pending attempt or contact siteYeti.";
        return;
      }
      const response=await stripe.handleNextAction({clientSecret:result.clientSecret});
      result=await call({op:"refresh"});
      if(response.error||result.status==="action")return finish("Check Billing to finish authentication.");
    }
    finish(({paid:"Test payment received",failed:"Payment failed. Review the invoice to retry.",refunded:"Payment refunded"})[result.status]||
      "Payment submitted. Billing will update after verification.");
  }
  async function submit(){
    const {error}=await elements.submit();
    if(error){message.textContent="Review the payment details.";primary.disabled=false;return;}
    if(setup){
      const response=await stripe.confirmSetup({elements,redirect:"if_required"});
      if(response.error){message.textContent="Check the test payment method and try again.";primary.disabled=false;return;}
      await call({op:"refreshSetup"});
      return finish("Setup submitted. Check Payment Methods for confirmation.");
    }
    const response=await stripe.createConfirmationToken({elements});
    if(response.error){message.textContent="Check the test payment method and try again.";primary.disabled=false;return;}
    await check(await call({op:"pay",token:response.confirmationToken.id,revision}));
  }
  async function mount(){
    stripe=await stripeFor(call);
    if(!dialog.open)return;
    if(resume){
      const result=await call({op:"refresh"});
      if(result.status==="action"&&result.clientSecret){
        message.textContent="Continue authentication or cancel the pending attempt.";
        return action("Continue authentication",()=>check(result));
      }
      return check(result);
    }
    let options;
    if(setup){
      if(!box.checked)return;
      box.disabled=true;
      const response=await call({op:"enroll",revision,accept:true,text});
      options={clientSecret:response.clientSecret};
    }else{
      const currency=row.invoice.currency;
      options={mode:"payment",currency:currency.toLowerCase(),amount:row.amount,paymentMethodTypes:methods(currency),
        ...(currency==="USD"?{paymentMethodOptions:{us_bank_account:{verification_method:"instant"}}}:{})};
    }
    elements=stripe.elements({...options,appearance:{theme:"stripe",variables:{colorPrimary:"#0871c5",borderRadius:"10px"}}});
    element=elements.create("payment",{layout:"tabs"});
    element.on("ready",()=>{message.textContent="";action(setup?"Confirm test autopay":"Pay "+total+" · Test",submit);});
    element.on("loaderror",()=>{message.textContent="Could not load the Stripe form.";});
    element.mount(dialog.querySelector(".stripe-element"));
  }
  if(manage){
    if(entry.status==="pending"){
      const refresh=document.createElement("button");
      refresh.textContent="Check setup";
      refresh.onclick=()=>run(async()=>{await call({op:"refreshSetup"});finish("Check Payment Methods for the latest status.");});
      primary.before(refresh);
    }
    action(entry.status==="active"?"Turn off autopay":"Cancel setup",async()=>{
      await call({op:"revoke"});
      finish("Test autopay is off.");
    });
  }else if(setup){
    box.onchange=()=>{primary.disabled=!box.checked;};
    action("Continue to test method",mount);
  }else{
    primary.textContent=resume?"Checking payment…":"Loading test payment…";
    run(mount);
  }
}
