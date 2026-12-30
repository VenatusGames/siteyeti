import {initializeApp} from "firebase/app";
import {checkout,localPayments,sandboxPayments,watchPaymentPlans,offerAutopay} from "./stripe-checkout.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged,setPersistence,browserSessionPersistence,connectAuthEmulator} from "firebase/auth";
import {getFirestore,doc,collection,addDoc,deleteDoc,deleteField,setDoc,updateDoc,serverTimestamp,runTransaction,getDocFromServer,onSnapshot,query,where,connectFirestoreEmulator} from "firebase/firestore";
import {affectsPage,frameUpdates,liveRows,mergeFeeRows,deferredLists,pageLists,planningStreams} from "./workspace-data.js";
import {trackUnread,mountHistory,chatFolders} from "./unread.js";
import {adminOverview,attentionTasks,overviewShortcut,paintSupport,refreshClock} from "./overview.js";
import {confirmRemoval} from "./confirm-removal.js";
import {openSiteAccess} from "./site-access.js";
import {loginWithUsername,loginError} from "./credentials.js";
import {portalSections,portalPage,clientPortals,clientSections,adminDocumentTabs,clientDocumentTabs,clientDestination,documentQueue} from "./portal.js";
import {contractLibrary,editTemplate,templates,terms,previewTemplate} from "./contracts.js";
import {proposalLibrary,templateAction,reusableContent,templateRecord,writeTemplate} from "./proposal-templates.js";
import {allSigned,signedFor,signedArchive,bindArchive,showContract,contractDocument} from "./signed-contracts.js";
import {invoiceCards,invoiceProgress,paymentLabel} from "./document-cards.js";
import {amounts} from "./amounts.js";
import {expensePage,expenseAction} from "./expenses.js";
import {ranges,revenueReport,revenuePage,overviewMetrics,bindMonthlyChart} from "./revenue.js";
import {mountPlanning,mountPlanningWidget,mountClientNotes} from "./planning.js";
import {mountPlanner} from "./planner.js";
import {mountFiles,watchRequests} from "./files.js";
import {mountDemos} from "./demos.js";
import {mountClientWork} from "./client-work.js";
import {syncInvoiceItems} from "./invoice-work.js";
import {billingState,billingPage,billingSummary,recordPayment,reviewPayment,issueReady,downloadReceipt,forecastPanel} from "./billing.js";
import {audit} from "./billing-store.js";
import {businessDate,paymentState} from "./functions/billing-core.js";
import {createListSearch} from "./list-search.js";
import {probeSite,siteStatus,checkInterval,shouldPublish} from "./site-health.js";
import editor from "./editor.html";
import {emailPage,resetEmail,recipientFromClient} from "./email.js";
import {clientAction,directory,profile,ownProfile,watchPortal,passwordDialog,isProspect} from "./clients.js";
import {mountOutreach} from "./outreach.js";
import {clientAvatar} from "./client-picture.js";
import {editAdminAccount} from "./admin-account.js";
import {productPage,productAction,pickProducts,productForm} from "./products.js";
import {proposalList,proposalPage,proposalAction,watchProposal,convertAccepted,prepareProposal} from "./proposals.js";

const $=s=>document.querySelector(s);
const listSearch=createListSearch();
const editorVersion=new URL(document.currentScript.src).searchParams.get("v");
const editorQuery=editorVersion?"?v="+encodeURIComponent(editorVersion):"";
const escapeText=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const invite=location.hash.match(/^#chat\/([A-Za-z0-9]{20})$/)?.[1];
const reviewRoute=location.hash.match(/^#proposal\/([a-f0-9-]{36})(?:\/(contract))?$/);
const review=reviewRoute?.[1];
window.addEventListener("hashchange",()=>location.reload());
const paths={
 Files:"M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18",
 Projects:"M3 4h18v16H3zM8 8v7m4-7v4m4-4v9",
 Calendar:"M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M8 14h1m5 0h1m-7 3h1",
 Overview:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
 Clients:"M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M16 4q7 3 0 7m2 4q4 1 4 6",
 Planning:"M6 3h13a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6zM3 7h5M3 12h5M3 17h5M11 8h5M11 12h5",
 Sites:"M3 4h18v16H3zM3 9h18M7 6.5h1M11 6.5h1",
 Demos:"M2 4h20v14H2zM8 21h8M12 18v3M10 8l5 3-5 3z",
 "Site Portal":"M3 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1M9.5 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8M19 7v6M16 10h6",
 Documents:"M8 3h8l5 5v10H8zM16 3v5h5M3 7v15h13M11 11h7m-7 3h5",
 Billing:"M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM2 10h20M6 15h4",
 Products:"M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5",
 Revenue:"M3 6h18v12H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M6 12h.5M18 12h-.5",
 Messages:"M4 4h16v13H9l-5 4zM8 9h8m-8 4h5",
 Email:"M3 5h18v14H3zM3 6l9 7 9-7",
 Settings:"M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10M9 4h4v4H9zM14 10h4v4h-4zM6 16h4v4H6z",
 Analytics:"M3 3v18h18M7 16v-4m5 4V6m5 10V9"
};
const workspaceSections=["Overview","Clients","Sites","Documents","Billing","Products","Revenue","Messages"];
const marketingSections=["Demos","Email"];
const planningSections=["Planning","Projects","Calendar"];
const adminSections=[...workspaceSections,...planningSections,...marketingSections,"Needs Attention"];
let planner,library;
let fileRequests=[];
let db,auth,user,section="Overview",money="USD",roomId=invite,stopChat,toastTimer;
let replyName="",unread,selectedSite="",stopPlanning,planningWidget,stopDemos,siteDirectory,clientPanels;
let proposalSignature,editAccount;
let archiveOpen=false;
const data={invoices:[],sites:[],rooms:[],proposals:[],products:[],expenses:[]};
let financeTab="Revenue",expenseError=false;
let billing=billingState();
let payments;
const testCheckout=EMULATOR_TEST&&new URLSearchParams(location.search).has("stripeTest");
const reportView={range:"all",chart:"compare",month:""};
const filters={search:"",client:"",billing:""};
const expenseContext=()=>({...context(),money,metric,filters});
data.clients=[];
data.prospects=[];
data.clientContacts=[];
data.emailTemplates=[];
data.contractTemplates=[];
data.proposalTemplates=[];
data.billPlans=[];
data.billingLog=[];
data.autopayRequests=[];
let documentTab="Proposals";
const portalRoute=location.hash.match(/^#client\/([a-zA-Z0-9]{20})(?:\/(messages|billing|invoices|proposals|contracts|files|sites|settings|documents(?:\/(?:proposals|contracts|invoices|signed-documents))?))?$/);
const portal=portalRoute?.[1];
const documentTabs=portal?clientDocumentTabs:adminDocumentTabs;
function selectSection(target){
  const isTab=documentTabs.includes(target);
  section=isTab?"Documents":target;
  documentTab=isTab?target:target==="Documents"?documentQueue(data,portal).firstTab:"Proposals";
}
let proposalId=null,clientId=null,notifications=null,passwordSession=false;
let clientTab="Overview",clientDraft="",potentialClients=false,clientRange="all";
function showClient(id,tab="Overview"){
  if(clientId!==id){clientDraft="";clientRange="all";}
  section="Clients";clientId=id;roomId=id;clientTab=tab;
  render();
  window.scrollTo(0,0);
}
const arrowOut='<svg class="arrow arrow-out" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><use href="#action-arrow"/></svg>';
const context=()=>({db,data,btn,arrowOut,price,escapeText,toast,edit,today,review,blocked,uid:user.uid,adminEmail:user.email,payments,proposalSignature,editAccount,reviewer:replyName||user.email,invoiceList,showClient,changeInvoice,render,editorQuery,billingSummary,open:id=>{
  documentTab="Proposals";section="Documents";proposalId=id;render();window.scrollTo(0,0);
},openBilling:currency=>{
  billing.tab="Overview";billing.currency=currency;
  selectSection("Billing");render();window.scrollTo(0,0);
}});
const subscriptions=[];
let loadLibrary,loadPreferences,watchPlanning,financeCache;
const updates=frameUpdates(keys=>{
  if(!user)return;
  const portalMenuChanged=portal&&keys.includes("sites")&&
    !$("nav").dataset.view?.startsWith("client"+!!clientPortals(data).length);
  if(keys.includes("clients"))paintFileRequests();
  if(keys.includes("ready")||portalMenuChanged||keys.some(key=>affectsPage(key,section,clientId&&!portal?clientTab:"")))return render();
  if(keys.includes("invoices")||keys.includes("proposals")){
    $(".document-editor")?.refreshInvoice?.();
    paintDocumentBadge(documentQueue(data,portal).total);
  }
});
const siteChecks=new Map();
const btn=(name,action,id="",style="")=>'<button class="'+style+'" data-action="'+action+'" data-id="'+escapeText(id)+'">'+escapeText(name)+'</button>';
const empty=(title,body)=>'<div class="empty"><img alt="" src="assets/yeti-face.svg"><h3>'+title+'</h3><p>'+body+'</p></div>';
function metric(label,value,info,destination){
  const body='<small>'+label+'</small><strong>'+escapeText(value)+'</strong><small>'+info+'</small>';
  if(destination==="Expenses")return '<button class="metric" data-action="expense-client" data-id="">'+body+'</button>';
  if(destination==="Invoices")return '<button class="metric" data-action="nav" data-id="Invoices">'+body+'</button>';
  return '<div class="metric">'+body+'</div>';
}
const stamp=()=>({by:user.uid,updated:serverTimestamp()});
const price=(n,c=money)=>(n/100).toLocaleString("en-US",{style:"currency",currency:c});
const when=t=>t?.toDate().toLocaleString() || "Saving…";
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
function toast(text){
  clearTimeout(toastTimer);
  $("#toast").textContent=text;
  $("#toast").hidden=false;
  toastTimer=setTimeout(()=>$("#toast").hidden=true,5000);
}
function gate(message,enabled=false){
  $("#notice").textContent=message;
  $("#login").disabled=!enabled;
  $("#password-login button").disabled=!enabled;
}
function setupDrawer(){
  const toggle=$("#drawer-toggle"),workspace=$("#workspace"),sidebar=$("#sidebar");
  toggle.hidden=!!(invite||review);
  const key="siteYeti.sidebar."+user.uid;
  const mobile=matchMedia("(max-width:780px)");
  let open=true,drag=null,frame=0,suppressClick=false;
  try{open=toggle.hidden||localStorage.getItem(key)!=="closed";}catch{}
  function settle(){
    cancelAnimationFrame(frame);
    frame=0;
    workspace.classList.remove("drawer-moving","drawer-dragging");
    workspace.style.removeProperty("--drawer-size");
    workspace.classList.toggle("drawer-closed",!open);
    sidebar.hidden=!open;
    sidebar.inert=!open;
    toggle.setAttribute("aria-expanded",String(open));
    toggle.title=(open?"Close":"Open")+" Sidebar";
    toggle.setAttribute("aria-label",toggle.title);
  }
  settle();
  const resize=size=>workspace.style.setProperty("--drawer-size",size+"px");
  // Keep the panel at its natural size and slide it behind the viewport edge.
  function measure(){
    workspace.classList.remove("drawer-closed");
    sidebar.hidden=false;
    const full=mobile.matches?sidebar.offsetHeight:sidebar.offsetWidth;
    const size=open?full:0;
    resize(size);
    workspace.classList.add("drawer-moving");
    return {full,size};
  }
  function slide(expanded,{full,size}){
    workspace.classList.remove("drawer-dragging");
    open=expanded;
    try{localStorage.setItem(key,expanded?"open":"closed");}catch{}
    const target=open?full:0;
    const start=performance.now();
    const instant=target===size||matchMedia("(prefers-reduced-motion: reduce)").matches;
    function tick(now){
      const progress=instant?1:Math.min(1,(now-start)/170);
      if(progress>=1){
        settle();
        if(open)$("nav .active")?.scrollIntoView({block:"nearest",inline:"nearest"});
        return;
      }
      resize(target+(size-target)*(1-progress)**3);
      frame=requestAnimationFrame(tick);
    }
    tick(start);
  }
  toggle.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||drag)return;
    if(frame)settle();
    suppressClick=false;
    const axis=mobile.matches?"clientY":"clientX";
    drag={id:e.pointerId,axis,start:e[axis]};
    toggle.setPointerCapture(e.pointerId);
  };
  toggle.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const delta=e[drag.axis]-drag.start;
    if(!drag.full){
      if(Math.abs(delta)<5)return;
      suppressClick=true;
      Object.assign(drag,measure());
      workspace.classList.add("drawer-dragging");
    }
    drag.size=Math.max(0,Math.min(drag.full,(open?drag.full:0)+delta));
    resize(drag.size);
  };
  toggle.onpointerup=toggle.onpointercancel=toggle.onlostpointercapture=e=>{
    if(drag?.id!==e.pointerId)return;
    const gesture=drag;
    drag=null;
    if(!gesture.full){
      // A touch tap immediately after swiping may have no synthetic click.
      if(e.type==="pointerup"&&e.pointerType==="touch"){
        suppressClick=true;
        slide(!open,measure());
      }
      return;
    }
    const distance=open?gesture.full-gesture.size:gesture.size;
    const change=e.type==="pointerup"&&distance>=Math.min(48,gesture.full/3);
    slide(change?!open:open,gesture);
  };
  toggle.onclick=e=>{
    if(drag||(suppressClick&&e.detail))return;
    if(frame)settle();
    slide(!open,measure());
  };
}
function reset(){
  updates.clear();
  loadLibrary=undefined;
  loadPreferences=watchPlanning=undefined;
  financeCache=undefined;
  passwordSession=false;
  clientTab="Overview";clientDraft="";
  archiveOpen=false;
  payments=undefined;
  clientPanels?.stop();
  clientPanels=null;
  planner?.stop();
  planner=null;
  library?.stop();
  library=null;
  fileRequests=[];
  siteDirectory?.stop();
  siteDirectory=null;
  listSearch.reset();
  stopPlanning?.();
  stopPlanning=null;
  planningWidget?.stop();
  planningWidget=null;
  stopDemos?.();
  stopDemos=null;
  resetEmail();
  billing=billingState();
  financeTab="Revenue";
  Object.assign(reportView,{range:"all",chart:"compare",month:""});
  expenseError=false;
  Object.assign(filters,{search:"",client:"",billing:""});
  subscriptions.splice(0).forEach(stop=>stop());
  stopChat?.();
  stopChat=null;
  unread?.close();
  unread=null;
  replyName=selectedSite="";
  proposalSignature=editAccount=undefined;
  $("#admin-name").onclick=null;
  notifications=null;
  $("#admin-name").hidden=true;
  $("#password-login").reset();
  $("#password-login [name=password]").type="password";
  $("#login-error").textContent="";
  document.body.classList.remove("portal");
  $(".document-editor")?.remove();
  siteChecks.clear();
  document.querySelectorAll(".product-dialog,.contract-dialog,.signed-view").forEach(dialog=>{dialog.close();dialog.remove();});
  $("dialog").close();
  $("#workspace").hidden=true;
  $("#gate").hidden=false;
  $("#content").replaceChildren();
  $("#fields").replaceChildren();
  $("#who").textContent="";
  roomId=invite;
  documentTab="Proposals";
  $("#document-tabs").hidden=true;
  $("#client-tabs").hidden=true;
  potentialClients=false;
  proposalId=null;
  clientId=null;
  $("nav").replaceChildren();
  $("#actions").replaceChildren();
  section=invite?"Messages":"Overview";
  $("#toast").hidden=true;
  for(const key of Object.keys(data)) data[key]=[];
  user=null;
}
async function logout(){
  reset();
  if(auth) await signOut(auth);
  location.replace(location.pathname+location.search);
}
let denied=false;
function blocked(){
  reset();
  denied=true;
  gate("Access denied or connection lost. Use a team account or a login enabled by siteYeti.",!!auth);
  if(auth?.currentUser)signOut(auth).catch(()=>gate("Could not sign out. Close this tab and try again."));
}
async function start(){
  // Old production shares use unmarked hashes. Never authenticate them in the lab.
  if(!EMULATOR_TEST){
    if(location.origin!=="https://siteyeti.dev"||location.pathname!=="/dev/"||window.siteYetiSandbox?.projectId!=="siteyeti-dev")return gate("Sandbox configuration unavailable.");
    if(!new URLSearchParams(location.search).has("sandbox")){
      if(portal||review||invite)return location.replace("/portal/"+location.hash);
      history.replaceState(null,"","/dev/?sandbox=1"+location.hash);
    }
  }
  if(portal){
    $(".welcome h1").textContent="Client Portal";
    $(".welcome small").textContent="Private Client Access";
  }
  if(review){
    document.body.classList.add("client-review");
    $(".welcome h1").textContent="Review Proposal";
    $(".welcome small").textContent="Private Client Link";
  }
  if(invite){
    $(".welcome h1").textContent="Client Messages";
    $(".welcome small").textContent="Private Conversation";
  }
  const config=EMULATOR_TEST?{projectId:"demo-siteyeti",apiKey:"demo-key",authDomain:"demo-siteyeti.firebaseapp.com",appId:"demo-app"}:window.siteYetiSandbox;
  if(EMULATOR_TEST&&!testCheckout&&!new URLSearchParams(location.search).has("passwordTest")){
    const app=initializeApp(config);
    db=getFirestore(app);
    const email=new URLSearchParams(location.search).get("test")||TEST_ADMIN;
    connectFirestoreEmulator(db,"127.0.0.1",8787,{mockUserToken:{sub:email,email,email_verified:true,firebase:{sign_in_provider:"google.com"}}});
    await authorize({uid:email,email});
    return;
  }
  if(!config?.projectId || !config.authDomain || !config.apiKey || !config.appId)
    return gate("Sign-in is locked until the Firebase project is connected.");
  const app=initializeApp(config);
  db=EMULATOR_TEST?getFirestore(app):getFirestore(app,"sandbox");
  auth=getAuth(app);
  if(EMULATOR_TEST){
    connectAuthEmulator(auth,"http://127.0.0.1:9099",{disableWarnings:true});
    connectFirestoreEmulator(db,"127.0.0.1",8787);
  }
  await setPersistence(auth,browserSessionPersistence);
  $("#show-password").onchange=e=>{
    $("#password-login [name=password]").type=e.target.checked?"text":"password";
  };
  $("#password-login").onsubmit=async event=>{
    event.preventDefault();
    const form=event.currentTarget;
    if(form.querySelector("button").disabled)return;
    const {username,password}=form.elements;
    $("#login-error").textContent="";
    denied=false;
    gate("Checking your login…");
    const secret=password.value;
    try{await loginWithUsername(db,auth,username.value,secret);}
    catch(error){
      gate("Admins use Google. Test clients use a sandbox username.",true);
      $("#login-error").textContent=loginError(error,secret);
      (error.code==="username-format"?username:password).focus();
    }finally{
      password.value="";
      password.type="password";
      $("#show-password").checked=false;
    }
  };
  const provider=new GoogleAuthProvider();
  provider.setCustomParameters({prompt:"select_account"});
  $("#login").onclick=async()=>{
    $("#login-error").textContent="";
    denied=false;
    gate("Waiting for Google…");
    try{await signInWithPopup(auth,provider);}
    catch(error){gate("Google sign-in did not finish. Try again. ("+error.code+")",true);}
  };
  onAuthStateChanged(auth,account=>{
    reset();
    if(!account && denied)return;
    if(!account)return gate(review||invite||portal?"Use the login assigned to your client profile.":"Sign in to your workspace or Client Portal.",true);
    // Restored background tabs shouldn't each read the workspace at startup.
    const open=()=>{
      if(document.hidden)return;
      document.removeEventListener("visibilitychange",open);
      if(auth.currentUser===account)authorize(account).catch(blocked);
    };
    if(!document.hidden)return open();
    document.addEventListener("visibilitychange",open);
    subscriptions.push(()=>document.removeEventListener("visibilitychange",open));
  },blocked);
}
async function authorize(account){
  gate("Verifying access…");
  const password=!!auth&&(await account.getIdTokenResult()).signInProvider==="password";
  // Ensure test-mode or globally open Firestore rules cannot unlock the UI.
  try {await getDocFromServer(doc(db,"access/closed"));return gate("Access locked. Check Firestore rules.");}
  catch(error){if(error.code!=="permission-denied")throw error;}
  let permit;
  try{
    permit=await getDocFromServer(doc(db,portal?"clients/"+portal:review?"proposals/"+review:invite?"rooms/"+invite:"access/team"));
  }catch(error){
    if(portal||review||invite||error.code!=="permission-denied")throw error;
    const own=await ownProfile(db,account,password);
    if(!own || (auth && auth.currentUser!==account))throw error;
    location.replace("#client/"+own);
    return;
  }
  if(auth && auth.currentUser!==account)return;
  if((invite||review) && (!permit.data()?.active || !permit.data().clientId))return blocked();
  user=account;
  $("#who").textContent=password?"Client Account":user.email;
  $("#logout").onclick=logout;
  setupDrawer();
  $("#gate").hidden=true;
  $("#workspace").hidden=false;
  if(!review)unread=trackUnread(db,account.uid,!!(portal||invite),showPreview,toast,
    (inbox,failed)=>paintSupport(data,inbox,failed,escapeText));
  if(portal){
    if(!permit.data()?.active||(password?permit.data().passwordUid!==account.uid:permit.data().email!==account.email))return blocked();
    passwordSession=password;
    document.body.classList.add("portal");
    document.title="siteYeti · Sandbox Client Portal";
    $("#who").textContent=password?"@"+permit.data().username:user.email;
    selectSection(clientDestination(portalRoute[2]));
    clientId=roomId=portal;
    unread.sync([portal]);
    data.clients=[{...permit.data(),id:portal}];
    if(testCheckout){
      payments=localPayments(auth.app);
      if(payments)watchPaymentPlans({...context(),render:()=>{if(user===account)updates.schedule("payments");}},portal,subscriptions);
    }else if(!EMULATOR_TEST){
      sandboxPayments(auth.app,portal).then(session=>{
        if(!session||auth.currentUser!==account||clientId!==portal||user!==account)return;
        payments=session;
        watchPaymentPlans({...context(),render:()=>{if(user===account)updates.schedule("payments");}},portal,subscriptions);
        updates.schedule("payments");
      }).catch(()=>toast("Online payments are unavailable. Refresh Billing or contact siteYeti."));
    }
    watchPortal(context(),portal,subscriptions,key=>{
      if(user===account)updates.schedule(key==="clients"?"ready":key);
    });
    loadPreferences=()=>{
      loadPreferences=undefined;
      const preference=doc(db,"clients",portal,"preferences","notifications");
      subscriptions.push(onSnapshot(preference,{includeMetadataChanges:true},snap=>{
        notifications={enabled:snap.data()?.emailEnabled!==false,pending:snap.metadata.hasPendingWrites};
        if(section==="Settings")updates.schedule("preferences");
      },()=>{
        notifications={error:true};
        if(section==="Settings")updates.schedule("preferences");
      }));
    };
    return;
  }
  if(review){
    subscriptions.push(watchProposal(context(),reviewRoute[2]==="contract"));
    return;
  }
  if(invite){
    section="Messages";
    unread.sync([invite]);
    data.rooms=[{...permit.data(),id:invite}];
    subscriptions.push(onSnapshot(doc(db,"rooms",invite),d=>{
      if(!d.exists() || !d.data().active)blocked();
    },blocked));
    render();
    return;
  }
  $("#content").textContent="Loading workspace…";
  $("#admin-name").hidden=false;
  const profileRef=doc(db,"adminProfiles",account.uid);
  subscriptions.push(onSnapshot(profileRef,snap=>{
    replyName=snap.data()?.name||"";
    proposalSignature=snap.data()?.proposalSignature;
    $("#admin-name").textContent=replyName||"My Account";
    if(section==="Documents"&&proposalId)render();
  },()=>{replyName="";proposalSignature=undefined;}));
  editAccount=setup=>editAdminAccount(profileRef,context(),replyName,setup);
  $("#admin-name").onclick=()=>editAccount(false);
  const streams=planningStreams(onSnapshot,document);
  watchPlanning=streams.watch;
  subscriptions.push(streams.close);
  const required=Object.keys(data).filter(key=>!deferredLists.includes(key));
  const ready=new Set(),started=new Set();
  let initialized=false,stopFees;
  // Keep the full ledger out of startup. Fee rows and later reopens are
  // sufficient for Revenue, including corrections to a prior payment.
  const waiting=new Map();
  loadLibrary=(key,whenReady)=>{
    if(ready.has(key)){whenReady?.();return true;}
    if(whenReady)waiting.set(key,whenReady);
    if(started.has(key))return false;
    started.add(key);
    const source=key==="activity"?"billingLog":key;
    const read=liveRows(source);
    const ref=collection(db,source);
    const list=key==="autopayRequests"?query(ref,where("requested","==",true)):ref;
    subscriptions.push(onSnapshot(list,{includeMetadataChanges:key==="activity"},snap=>{
      if(user!==account)return;
      // Local cache may only contain the filtered fee rows. Wait for the
      // complete server snapshot before retiring the two summary streams.
      if(key==="activity"&&!ready.has(key)&&snap.metadata.fromCache)return;
      if(ready.has(key)&&snap.docChanges?.().length===0)return;
      if(key==="activity"){stopFees?.();stopFees=null;}
      data[source]=ready.has(key)?read(snap):read({docs:snap.docs});
      ready.add(key);
      updates.schedule(source);
      const callback=waiting.get(key);
      waiting.delete(key);
      callback?.();
    },blocked));
    return false;
  };
  subscriptions.push(watchRequests(context(),rows=>{
    if(user!==account)return;
    fileRequests=rows;
    paintFileRequests();
  }));
  let day=businessDate();
  function tick(){
    if(document.hidden||user!==account||!initialized)return;
    issueReady(context(),billing);
    const next=businessDate();
    if(day!==next&&["Clients","Calendar","Projects","Billing","Revenue","Overview"].includes(section))updates.schedule("ready");
    day=next;
  }
  const timer=setInterval(tick,60000);
  document.addEventListener("visibilitychange",tick);
  subscriptions.push(()=>{
    clearInterval(timer);
    document.removeEventListener("visibilitychange",tick);
  });
  function received(key,pending){
    const first=!initialized;
    ready.add(key);
    if(!initialized)initialized=required.every(k=>ready.has(k));
    if(!initialized)return;
    if(first||key==="rooms"||key==="clients")syncInbox();
    updates.schedule(first?"ready":key);
    if(!pending&&(first||key==="billPlans"||key==="clients"))issueReady(context(),billing);
  }
  for(const key of required){
    const ref=collection(db,key);
    if(key==="billingLog"){
      // Independent single-field indexes also cover older reopens without a fee field.
      const parts=new Map();
      const stops=[where("fee",">",0),where("action","==","open")].map(filter=>{
        const read=liveRows(key);
        return onSnapshot(query(ref,filter),snap=>{
          if(user!==account||ready.has("activity"))return;
          parts.set(filter,read(snap));
          if(parts.size!==2)return;
          data.billingLog=mergeFeeRows(...parts.values());
          received(key,false);
        },blocked);
      });
      stopFees=()=>stops.forEach(stop=>stop());
      subscriptions.push(stopFees);
      continue;
    }
    const read=liveRows(key);
    const stop=onSnapshot(ref,{includeMetadataChanges:key==="billPlans"},snapshot=>{
      if(user!==account)return;
      if(key==="billPlans"&&ready.has(key)&&snapshot.docChanges?.().length===0){
        if(initialized&&!snapshot.metadata.hasPendingWrites)issueReady(context(),billing);
        return;
      }
      data[key]=read(snapshot);
      if(key==="proposals" && !snapshot.metadata.hasPendingWrites)convertAccepted(context());
      received(key,snapshot.metadata.hasPendingWrites);
    },error=>{
      if(key!=="expenses")return blocked(error);
      expenseError=true;
      data.expenses=[];
      received(key,false);
    });
    subscriptions.push(stop);
  }
}
start().catch(blocked);

function invoiceList(list,compact=false){
  if(!list.length)return empty("No Invoices Yet","Create an invoice to start tracking payments.");
  return invoiceCards({escapeText,price,btn,today,payments,compact},list,!!portal);
}
function finance(){
  const overview=section==="Overview";
  const day=today(),range=overview?"all":reportView.range;
  const inputs=[money,day,range,data.clients,data.invoices,data.expenses,data.billingLog];
  if(!financeCache||inputs.some((v,i)=>v!==financeCache.inputs[i])){
    financeCache={inputs,report:revenueReport(data,money,day,range)};
  }
  const {report}=financeCache;
  const ctx={...context(),metric,when,expenseError};
  return overview?overviewMetrics(ctx,report):revenuePage(ctx,report,reportView);
}
function sites(list,cards=section==="Sites"){
  if(!list.length)return empty("No Sites Yet","Add a site to check its latest response.");
  const names=new Map(data.clients.map(c=>[c.id,c.name]));
  const items=list.map(s=>{
    const kind=s.kind||"Site";
    const address=s.url.slice(8).replace(/\/$/,"");
    const name=s.label||address;
    const client=s.companyOwned?"VGDev LLC":names.get(s.clientId);
    const inactive=!s.companyOwned&&s.active===false;
    const checkState=siteChecks.get(s.id);
    const local=checkState?.url===s.url?checkState:null;
    const [label,status]=siteStatus(!navigator.onLine?"Browser offline":local?.running&&!local.automatic?"Checking…":local?.unsaved||s.result);
    const badge='<span class="tag '+status+'" title="Shared status updated '+escapeText(when(s.updated))+'">'+escapeText(label)+'</span>';
    const link='<a class="out-link" href="'+escapeText(s.url)+'" title="'+escapeText(s.url)+'" target="_blank" rel="noopener noreferrer"><span>'+escapeText(name)+'</span>'+arrowOut+'</a>';
    const check=portal?'<button data-action="portal-nav" data-id="Analytics" data-site="'+escapeText(s.id)+'">View Analytics</button>':btn("Check","check",s.id);
    const access=s.sitePortal&&s.portalId?btn("Site Portal","site-access",s.id,"portal-open"):"";
    if(!cards){
      const details=[kind,portal?address:client,inactive?"Inactive":"",!portal&&when(s.updated)].filter(Boolean);
      return '<div class="row"><div>'+link+'<small>'+escapeText(details.join(" · "))+'</small></div><div class="tools">'+badge+check+access+'</div></div>';
    }
    const icon=kind==="Tool"?"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z":paths.Sites;
    const owner=client||"Unassigned";
    return '<article class="site-card" data-site="'+escapeText(s.id)+'" aria-label="'+escapeText(name)+'">'+
      '<a class="site-preview" href="'+escapeText(s.url)+'" target="_blank" rel="noopener noreferrer" tabindex="-1" aria-label="Open '+escapeText(name)+'">'+
      '<iframe title="Preview of '+escapeText(name)+'" loading="lazy" sandbox="allow-scripts" credentialless referrerpolicy="no-referrer" tabindex="-1" inert src="'+escapeText(s.url)+'"></iframe></a>'+
      '<div class="site-details"><div class="site-top"><span class="site-kind '+(kind==="Tool"?"tool":"")+'"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icon+'"/></svg>'+escapeText(kind)+'</span>'+badge+'</div>'+
      '<div class="site-info"><h2>'+link+'</h2><small title="'+escapeText(address)+'">'+escapeText(address)+'</small>'+
      '<div class="site-owner">'+(inactive?'<span class="tag">Inactive</span>':"")+'<span title="'+escapeText(owner)+'">'+escapeText(owner)+'</span></div></div>'+
      '<div class="site-controls">'+check+access+(portal?"":btn("Edit","asset-edit",s.id)+btn("Remove","removeSite",s.id,"link danger"))+'</div></div></article>';
  }).join("");
  return cards?'<div class="site-grid">'+items+'</div>':items;
}
function siteDirectoryPage(){
  if(!data.sites.length)return sites([]);
  const group=(key,title,rows)=>'<section data-site-group="'+key+'"'+(rows.length?"":" hidden")+'><h2>'+title+'</h2>'+
    (rows.length?sites(rows,true):'<div class="site-grid"></div>')+'</section>';
  return group("company","VGDev LLC",data.sites.filter(s=>s.companyOwned))+
    group("other","Client &amp; Unassigned Sites",data.sites.filter(s=>!s.companyOwned))+
    '<p>Checks refresh every five minutes while this page is open. Reachable means the server responded but hid its HTTP status. If a preview is blocked, open the site directly.</p>';
}
// Keep live preview frames mounted when Firestore updates a status or another record.
function renderContent(html){
  const groups=document.querySelectorAll("#content > [data-site-group]");
  if(portal||section!=="Sites"||!groups.length||!data.sites.length){
    $("#content").innerHTML=html;
    return;
  }
  const next=document.createElement("template");
  next.innerHTML=html;
  for(const group of groups){
    const updated=next.content.querySelector('[data-site-group="'+group.dataset.siteGroup+'"]');
    syncSiteGrid(group.querySelector(".site-grid"),updated);
  }
}
function syncSiteGrid(grid,updatedGroup){
  const previous=new Map([...grid.children].map(card=>[card.dataset.site,card]));
  for(const card of updatedGroup.querySelectorAll(".site-card")){
    const old=previous.get(card.dataset.site);
    previous.delete(card.dataset.site);
    if(!old)grid.prepend(card);
    else if(old.querySelector(".site-preview").href!==card.querySelector(".site-preview").href)old.replaceWith(card);
    else{
      old.setAttribute("aria-label",card.getAttribute("aria-label"));
      old.querySelector("iframe").title=card.querySelector("iframe").title;
      old.querySelector(".site-preview").setAttribute("aria-label",card.querySelector(".site-preview").getAttribute("aria-label"));
      const details=old.querySelector(".site-details");
      const updated=card.querySelector(".site-details");
      if(!details.isEqualNode(updated))details.replaceWith(updated);
    }
  }
  for(const removed of previous.values())removed.remove();
}
function visibleContracts(){
  if(!portal&&!invite&&!review&&section==="Documents"&&documentTab==="Signed Documents"&&!proposalId)return allSigned(data);
  return signedFor(data,portal||clientId,!!portal);
}
function paintDocumentBadge(count){
  const badge=$('nav [data-id="Documents"] .unread-count');
  if(!badge)return;
  badge.hidden=!count;
  badge.textContent=count>99?"99+":count?String(count):"";
  badge.title=count+" document"+(count===1?"":"s")+" awaiting your action";
  badge.setAttribute("aria-label",badge.title);
}
function paintFileRequests(){
  if(portal||invite||review)return;
  const clients=new Map(data.clients.map(c=>[c.id,c.name]));
  const pending=fileRequests.filter(r=>clients.has(r.clientId));
  const nav=$('nav [data-id="Clients"]');
  if(nav){
    nav.querySelector(".file-count")?.remove();
    if(pending.length)nav.insertAdjacentHTML("beforeend",'<span class="unread-count file-count" title="File requests">'+pending.length+'</span>');
  }
  const panel=$(".file-requests");
  if(panel){
    panel.hidden=!pending.length;
    panel.innerHTML='<h2>File Requests</h2>'+pending.map(r=>btn(clients.get(r.clientId)+" · "+r.name,"file-request",r.clientId,"link")).join("");
  }
}
function render(){
  if(!user)return;
  updates.clear();
  const viewer=$(".signed-view");
  if(viewer&&!visibleContracts().some(p=>p.id===viewer.dataset.record))viewer.close();
  const activeClient=!portal&&section==="Clients"&&data.clients.find(c=>c.id===clientId);
  const fileClient=portal&&section==="Files"?data.clients[0]:clientTab==="Files"&&activeClient;
  if(library&&library.id!==fileClient?.id){
    library.stop();
    library=null;
  }
  if(planner){
    if(planner.section===section){
      planner.refresh();
      return paintDocumentBadge(documentQueue(data,portal).total);
    }
    planner.stop();
    planner=null;
  }
  if(!activeClient){clientTab="Overview";clientDraft="";}
  const potential=activeClient&&isProspect(data,activeClient.id);
  if(activeClient)potentialClients=potential;
  if(clientPanels&&(!activeClient||clientPanels.id!==activeClient.id||clientPanels.name!==activeClient.name||clientPanels.tab!==clientTab||
    clientPanels.email!==activeClient.email||clientPanels.potential!==potential)){
    clientPanels.stop();
    clientPanels=null;
  }
  const showOverview=!portal&&!invite&&!review&&section==="Overview";
  if(planningWidget&&!showOverview){
    planningWidget.stop();
    planningWidget=null;
  }
  if(stopPlanning){
    if(section==="Planning")return paintDocumentBadge(documentQueue(data,portal).total);
    stopPlanning();
    stopPlanning=null;
  }
  if(stopDemos){
    if(!portal&&section==="Demos")return paintDocumentBadge(documentQueue(data,portal).total);
    stopDemos();
    stopDemos=null;
  }
  $(".document-editor")?.refreshInvoice?.();
  const composer=$("#compose");
  const input=composer?.querySelector("textarea");
  const draft=input?.value;
  const sameRoom=composer?.dataset.room===roomId;
  const typing=input===document.activeElement;
  if(activeClient&&sameRoom)clientDraft=draft||"";
  const keepThread=stopChat&&stopChat.room===roomId&&
    (section==="Messages"||activeClient&&clientTab==="Messages");
  const previousThread=keepThread&&$(".thread");
  const previousScroll=previousThread?.scrollTop;
  if(!previousThread){stopChat?.();stopChat=null;}
  const portals=portal?clientPortals(data):[];
  if(section==="Site Portal"&&!portals.length)section="Sites";
  const currentPortal=section==="Site Portal"&&(portals.find(s=>s.id===selectedSite)||portals[0]);
  if(siteDirectory&&(!currentPortal||["id","portalId","label","url"].some(k=>siteDirectory.site[k]!==currentPortal[k]))){
    siteDirectory.stop();
    siteDirectory=null;
  }
  const label=name=>portal&&name==="Messages"?"Support":name==="Planning"?"Planning Notes":name==="Projects"?"Project Manager":name;
  const badge='<span class="unread-count" hidden></span>';
  const queue=documentQueue(data,portal);
  const selected=section==="Needs Attention"?"Overview":section;
  const navigation=names=>names.map(name=>'<button data-action="'+(portal?"portal-nav":"nav")+'" data-id="'+name+'" class="'+(selected===name?"active":"")+'"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>'+label(name)+(name==="Messages"||name==="Documents"?badge:"")+'</button>').join("");
  const navGroup=(id,title,sections)=>'<div class="nav-group '+id+'-nav" role="group" aria-labelledby="'+id+'-title">'+
    '<h2 id="'+id+'-title">'+title+'</h2>'+navigation(sections)+'</div>';
  const nav=$("nav");
  const navKey=invite?"":(portal?"client"+!!portals.length:"team")+selected;
  if(!nav.childElementCount||nav.dataset.view!==navKey){
    nav.dataset.view=navKey;
    nav.innerHTML=invite?"":portal?navigation(clientSections(portals)):
      navGroup("dashboard","siteYeti Dashboard",workspaceSections)+navGroup("planning","Planning",planningSections)+navGroup("marketing","Marketing",marketingSections);
    paintFileRequests();
    $("nav .active")?.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  paintDocumentBadge(queue.total);
  unread?.paint();
  $("#title").textContent=label(section);
  const currencies=["USD","CAD","GBP","EUR","AUD","NZD","INR","ZAR","PHP","SGD"];
  const currency='<select aria-label="Reporting currency" id="money">'+currencies.map(c=>'<option '+(money===c?"selected":"")+'>'+c+'</option>').join("")+'</select>';
  const create=btn("+ New Invoice","create","","primary");
  $("#actions").innerHTML="";
  const tabs=$("#document-tabs");
  const clientTabs=$("#client-tabs");
  clientTabs.hidden=!!portal||section!=="Clients"||!!activeClient;
  const documents=section==="Documents";
  if(documents&&proposalId&&!data.proposals.some(p=>p.id===proposalId))proposalId=null;
  tabs.hidden=!documents||!!proposalId;
  const {waiting,counts}=queue;
  if(!tabs.hidden){
    tabs.innerHTML=documentTabs.map(name=>
      '<button data-action="contract-tab" data-id="'+name+'" aria-pressed="'+(documentTab===name)+'">'+
      (name==="Proposals"?"Proposals &amp; Contracts":name)+
      (counts[name]?' <span class="tag signature-pending" title="Awaiting your action">'+counts[name]+'</span>':"")+'</button>').join("");
  }
  let html="";
  if(portal&&section==="Settings")loadPreferences?.();
  const lists=pageLists(section,documents?documentTab:billing.tab,clientTab);
  if(loadLibrary&&lists.map(key=>loadLibrary(key)).includes(false)){
    listSearch.hide();
    $("#content").textContent="Loading…";
    return;
  }
  if(section==="Billing"){
    billingPage({...context(),currencies,money,listSearch},billing,!!portal,$("#content"),$("#actions"));
    return;
  }
  const list=documents?documentTab:section;
  const searchable=section==="Sites"||list==="Invoices"||(portal&&list==="Signed Documents")||
    (list==="Proposals"&&!proposalId)||
    (!portal&&((section==="Clients"&&!clientId)||(section==="Messages"&&!roomId)));
  if(!searchable)listSearch.hide();
  if(currentPortal){
    selectedSite=currentPortal.id;
    if(portals.length>1){
      const picker=document.createElement("select");
      picker.setAttribute("aria-label","Choose a site");
      for(const s of portals)picker.add(new Option(s.label+" · "+new URL(s.url).host,s.id));
      picker.value=selectedSite;
      picker.onchange=()=>{selectedSite=picker.value;render();};
      $("#actions").append(picker);
    }
    // Keep credentials being entered intact across unrelated Firestore updates.
    if(!siteDirectory){
      const page=document.createElement("section");
      page.className="panel site-access site-members";
      $("#content").replaceChildren(page);
      siteDirectory={site:currentPortal,stop:openSiteAccess(context(),currentPortal,page)};
    }
    return;
  }
  if(portal){
    if(section==="Overview")$("#title").textContent="Client Portal";
    html=portalPage({...context(),sites,notifications,passwordSession},list,selectedSite);
  }else if(section==="Revenue"||section==="Overview"){
    $("#actions").innerHTML=showOverview?
      '<time class="overview-clock"><strong></strong><span></span></time>'+currency:
      currency+(expenseError?"":btn("+ Add Expense","expense-new","","primary"));
    $("#money").onchange=e=>{money=e.target.value;render()};
    if(section==="Revenue"){
      const tabs='<div class="finance-tabs" role="group" aria-label="Financial reports">'+["Revenue","Expenses"].map(name=>
        '<button data-action="finance-tab" data-id="'+name+'" aria-pressed="'+(financeTab===name)+'">'+name+'</button>').join("")+'</div>';
      const warning=expenseError?'<p class="panel danger">Expenses could not be loaded. Reload to retry. Expense totals are unavailable.</p>':"";
      if(financeTab==="Expenses"&&!expenseError){
        if(!$("#expense-view"))renderContent(tabs+'<div id="expense-view"></div>');
        expensePage(expenseContext(),$("#expense-view"),filters);
        return;
      }
      const range=financeTab==="Expenses"?"":'<select id="report-range" aria-label="Report period">'+ranges.map(([key,name])=>
        '<option value="'+key+'" '+(key===reportView.range?"selected":"")+'>'+name+'</option>').join("")+'</select>';
      html='<div class="split">'+tabs+range+'</div>'+warning+(financeTab==="Revenue"?finance():"");
      if(financeTab==="Revenue")html+=forecastPanel(context(),money);
    }else html=adminOverview({...context(),paths,sites},queue,finance(),siteChecks,navigator.onLine);
  }else if(section==="Needs Attention"){
    $("#actions").innerHTML=btn("Back to Overview","nav","Overview");
    html=attentionTasks({...context(),paths},queue,siteChecks,navigator.onLine,true);
  }else if(section==="Demos"){
    stopDemos=mountDemos(context(),$("#content"),$("#actions"));
    return;
  }else if(section==="Projects"||section==="Calendar"){
    planner=mountPlanner({...context(),watchPlanning},section,$("#content"),$("#actions"));
    return;
  }else if(section==="Planning"){
    stopPlanning=mountPlanning({...context(),watchPlanning,editor:()=>replyName||user.email},$("#content"),$("#actions"));
    return;
  }else if(documents){
    const selected=data.proposals.find(p=>p.id===proposalId);
    if(selected)$("#title").textContent=selected.contract?"Proposal & Contract":"Proposal Preview";
    $("#actions").innerHTML=selected?btn("All Proposals","nav","Proposals")+btn("Print / PDF","proposal-print",selected.id,"primary"):
      documentTab==="Invoices"?create:documentTab==="Templates"?
        btn("+ Proposal Template","template-new","","primary")+btn("+ Contract Template","contract-new"):
      documentTab==="Proposals"?btn("+ New Proposal","proposal-new","","primary"):"";
    if(documentTab==="Signed Documents"&&!selected){
      const input=$("#contract-search");
      const previous=input&&{value:input.value,focused:document.activeElement===input,start:input.selectionStart,end:input.selectionEnd};
      const records=visibleContracts();
      renderContent(signedArchive(context(),records));
      bindArchive($(".signed-archive"),data,records,previous);
      return;
    }
    if(selected)html=proposalPage(context(),selected);
    else if(documentTab==="Templates")html=proposalLibrary(context())+contractLibrary(context());
    else if(documentTab==="Invoices")html=invoiceList(data.invoices);
    else if(waiting.length){
      const pending=new Set(waiting);
      const others=data.proposals.filter(p=>!pending.has(p));
      html='<section class="offer-group"><h2>Awaiting Your Signature</h2>'+proposalList(context(),waiting,true)+'</section>';
      if(others.length)html+='<section class="offer-group"><h2>Other Proposals &amp; Contracts</h2>'+proposalList(context(),others,true)+'</section>';
    }else html=proposalList(context(),data.proposals,true);
  }else if(section==="Products"){
    $("#actions").innerHTML=btn("+ New Product","product-new","","primary");
    productPage(context(),$("#content"));
    return;
  }else if(section==="Clients"){
    const client=activeClient;
    $("#title").textContent=client?"Client Profile":"Clients";
    if(client){
      $("#actions").innerHTML=btn(potential?"Potential Clients":"All Clients","nav","Clients");
      html=profile({...context(),paths,sites,money,currency,clientRange,expenseError},client,clientTab);
    }else{
      $("#actions").innerHTML='<button id="clients-overdue" aria-pressed="false" hidden>Overdue</button>'+
        (potentialClients?btn("+ New Potential Client","client-new-potential","","primary"):btn("+ New Client","client-new","","primary"));
      const group=directory(context(),potentialClients);
      clientTabs.innerHTML=group.tabs;
      html='<section class="panel file-requests" hidden></section>'+group.html;
    }
  }else if(section==="Sites"){
    $("#actions").innerHTML=btn("+ Add Site or Tool","client-asset","","primary");
    html=siteDirectoryPage();
  }else if(section==="Email"){
    emailPage(context(),$("#content"),$("#actions"));
    return;
  }else if(section==="Messages"){
    if(!invite)$("#actions").innerHTML=btn("+ Start Chat","newRoom","","primary");
    html=messages();
  }
  renderContent(html);
  if(fileClient){
    const panel=$(".file-library");
    if(library)panel.replaceWith(library.panel);
    else library=mountFiles({...context(),token:()=>user.getIdToken()},fileClient.id,panel,!portal);
  }
  if(showOverview){
    $(".overview-finance .split").append($("#money"));
    refreshClock();
    const panel=$(".planning-widget");
    if(planningWidget)panel.replaceWith(planningWidget.panel);
    else{
      const stop=mountPlanningWidget({...context(),watchPlanning,editor:()=>replyName||user.email},panel);
      const clockTimer=setInterval(()=>{if(!document.hidden)refreshClock();},10000);
      planningWidget={panel,stop(){clearInterval(clockTimer);stop();}};
    }
  }
  const panel=activeClient&&$(".client-notes,.client-work,.client-outreach");
  if(panel){
    if(clientPanels){
      panel.replaceWith(clientPanels.panel);
      clientPanels.refresh?.();
    }
    else{
      const watcher=panel.matches(".client-outreach")?{stop:mountOutreach(context(),activeClient,panel,clientTab,potential)}:
        clientTab==="Notes"?{stop:mountClientNotes({...context(),editor:()=>replyName||user.email},activeClient,panel)}:
        mountClientWork({...context(),money},activeClient,panel);
      clientPanels={id:activeClient.id,name:activeClient.name,email:activeClient.email,potential,tab:clientTab,panel,...watcher};
    }
  }
  if(searchable)listSearch.bind(list,data,!!portal,list==="Clients"&&potentialClients?"Potential Clients":list);
  paintFileRequests();
  if(activeClient&&$("#client-range")){
    $("#client-range").onchange=e=>{clientRange=e.target.value;render();};
    $("#money").onchange=e=>{money=e.target.value;render();};
  }
  if($("#report-range")){
    $("#report-range").onchange=e=>{reportView.range=e.target.value;reportView.month="";render();};
    bindMonthlyChart($("#content"),reportView);
  }
  refreshSites();
  if(previousThread&&sameRoom&&composer&&$("#compose")){
    $("#compose").replaceWith(composer);
    if(typing)input.focus({preventScroll:true});
  }else if($("#compose")){
    $("#compose").dataset.room=roomId;
    if(activeClient)$("#compose textarea").value=clientDraft;
    else if(sameRoom&&draft)$("#compose textarea").value=draft;
  }
  if(previousThread&&$(".thread")){
    $(".thread").replaceWith(previousThread);
    previousThread.scrollTop=previousScroll;
  }else if(stopChat){
    stopChat();stopChat=null;
  }
  if($(".thread")&&roomId)watchChat();
}
function syncInbox(){
  const {archived}=chatFolders(data);
  const ids=data.rooms.map(r=>r.id).filter(id=>!archived.has(id)||archiveOpen||id===roomId);
  unread.sync(ids,archived);
}
function archiveButton(room,archived){
  return btn(archived?"Restore":"Archive",archived?"chat-restore":"chat-archive",room.id,"chat-archive");
}
function messages(){
  const room=data.rooms.find(x=>x.id===roomId);
  const {former,archived}=chatFolders(data);
  if(!room){
    const tabs='<div class="finance-tabs chat-tabs" role="group" aria-label="Conversation folders">'+
      '<button data-action="chat-inbox" aria-pressed="'+!archiveOpen+'">Inbox</button>'+
      '<button data-action="chat-archived" aria-pressed="'+archiveOpen+'">Archived ('+archived.size+')</button></div>';
    $("#actions").insertAdjacentHTML("afterbegin",tabs);
    const visible=data.rooms.filter(r=>archived.has(r.id)===archiveOpen);
    if(!visible.length)return '<section class="panel">'+(archiveOpen?
      empty("No Archived Chats","Archive a former client’s chat to keep it here."):
      empty("No Conversations",archived.size?"Open Archived to see past conversations.":"Create a client profile to start a private chat."))+'</section>';
    const clients=new Map(data.clients.map(c=>[c.id,c]));
    return '<section class="widget-grid inbox-grid" aria-label="Conversations">'+visible.map(r=>{
      const c=clients.get(r.clientId);
      const name=c?.name||r.archivedName||r.email||"Former client";
      const contact=c?(c.email||(c.username?"@"+c.username:c.contact)):archiveOpen?"Archived conversation":"Former client";
      const active=c?.active&&r.active;
      const status=!r.active?"Chat closed":active?"Client Portal":"Portal disabled";
      return `<article class="record-card chat-card" data-chat="${escapeText(r.id)}">
        <div class="split"><span class="chat-avatar">${clientAvatar(c||{name},escapeText)}<span class="unread-count" hidden></span></span>
          ${former.has(r.id)?archiveButton(r,archiveOpen):'<span class="tag '+(active?"paid":"")+'">'+status+'</span>'}</div>
        <div class="chat-client"><h2 title="${escapeText(name)}">${escapeText(name)}</h2>
          ${contact?'<small title="'+escapeText(contact)+'">'+escapeText(contact)+'</small>':""}</div>
        <div class="chat-preview"><strong></strong><p class="last-message">No messages yet.</p></div>
        <div class="chat-footer"><time></time><button class="link" data-action="room" data-id="${escapeText(r.id)}" aria-label="Open Chat with ${escapeText(name)}">Open Chat ${arrowOut}</button></div>
      </article>`;
    }).join("")+'</section>';
  }
  const past=!invite&&former.has(room.id);
  return '<section class="panel"><div class="split"><h2>'+escapeText(invite?"siteYeti Support":data.clients.find(c=>c.id===room.clientId)?.name||room.archivedName||room.email||"Former client")+'</h2>'+
    (invite?"":'<div class="tools">'+(past?archiveButton(room,archived.has(room.id)):"")+btn(archiveOpen?"Archived Chats":"All Chats","room")+'</div>')+
    '</div><div class="thread" aria-live="polite"></div>'+(!past&&room.active&&room.clientId?'<form id="compose"><textarea placeholder="Write a message…" aria-label="Message" maxlength="4000" required rows="2"></textarea><button class="primary">Send</button></form>':'<p>This conversation is closed.</p>')+'</section>';
}
function showPreview(row,message){
  const preview=row.querySelector(".last-message");
  const time=row.querySelector("time");
  const date=message?.updated?.toDate();
  row.querySelector(".chat-preview strong").textContent=message?(message.staff?message.senderName||"siteYeti":"Client"):"";
  preview.textContent=message?message.body.slice(0,200):"No messages yet.";
  preview.parentElement.classList.toggle("client-reply",!!message&&!message.staff);
  time.textContent=date?date.toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"";
  time.title=date?when(message.updated):"";
  if(date)time.dateTime=date.toISOString();
  else time.removeAttribute("datetime");
  const stamp=String(date?.getTime()||0);
  if(row.dataset.time===stamp)return;
  row.dataset.time=stamp;
  const next=[...row.parentNode.children].find(other=>other!==row&&Number(other.dataset.time||0)<Number(row.dataset.time));
  if(row.nextElementSibling!==(next||null))row.parentNode.insertBefore(row,next||null);
}
function watchChat(){
  const room=roomId;
  const thread=$(".thread");
  if(!thread)return;
  const ref=collection(db,"rooms",room,"messages");
  if(!stopChat){
    stopChat=mountHistory({reader:unread,room,ref,thread,blocked,toast,bubble:m=>({
      incoming:m.staff===!!(portal||invite),
      html:'<div class="bubble '+(m.by===user.uid?"mine":"")+'"><small>'+escapeText(m.staff?m.senderName||"siteYeti":"Client")+' · '+when(m.updated)+'</small>'+escapeText(m.body)+'</div>'
    })});
    stopChat.room=room;
  }
  const form=$("#compose");
  if(form)form.onsubmit=async e=>{
    e.preventDefault();
    const input=form.querySelector("textarea");
    const body=input.value.trim();
    if(!body)return;
    input.disabled=true;
    form.querySelector("button").disabled=true;
    try{
      const staff=!invite&&!portal;
      await addDoc(ref,{body,staff,...(staff&&replyName?{senderName:replyName}:{}),...stamp()});
      if(section==="Clients"&&clientId===room&&clientDraft.trim()===body){
        clientDraft="";
        const current=$("#compose textarea");
        if(current?.value.trim()===body)current.value="";
      }
      input.value="";
    }catch{toast("Message could not be sent.");}
    finally{input.disabled=false;form.querySelector("button").disabled=false;input.focus();}
  };
}
function promptForm(title,fields,submit,button="Save"){
  const modal=$("dialog");
  $("#modal h2").textContent=title;
  $("#fields").innerHTML=fields;
  $("#modal .primary").textContent=button;
  $("#cancel").onclick=()=>modal.close();
  $("#modal").onsubmit=async e=>{
    e.preventDefault();
      const field=$("#fields input, #fields select");
    $("#modal .primary").disabled=true;
    try{
      await submit(field.value.trim());
      modal.close();
    }catch(error){
      $("#fields p").textContent=error.message;
    }finally{$("#modal .primary").disabled=false;}
  };
  modal.showModal();
}
const showsSiteHealth=()=>section==="Sites"||section==="Overview"||section==="Needs Attention";
// Keep Firestore change streams connected. Only scale back browser work
// that actively polls third-party sites and can publish heartbeat writes.
const idleAfter=15*60*1000;
let lastActivity=Date.now();
function activity(){
  if(document.hidden)return;
  const now=Date.now(),resuming=now-lastActivity>=idleAfter;
  lastActivity=now;
  if(resuming)refreshSites();
}
for(const event of ["pointerdown","pointermove","keydown","scroll","focus"])
  window.addEventListener(event,activity,{passive:true,capture:true});
function refreshSites(){
  if(!EMULATOR_TEST||!user||portal||review||invite||document.hidden||!navigator.onLine)return;
  const visible=showsSiteHealth()?data.sites:[];
  const idle=Date.now()-lastActivity>=idleAfter;
  let available=4-[...siteChecks.values()].filter(x=>x.running).length;
  for(const site of visible){
    const last=siteChecks.get(site.id);
    if(last?.url===site.url&&(last.running||Date.now()-last.time<checkInterval))continue;
    if(idle&&last?.url===site.url&&!last.unsaved&&siteStatus(site.result)[1]!=="bad"&&
      Date.now()-last.time<6*checkInterval)continue;
    const age=Date.now()-(site.updated?.toMillis()||0);
    if(!last&&age>=0&&age<checkInterval&&site.result&&!["Checking…","Unchecked"].includes(site.result))continue;
    if(available--<=0)break;
    checkSite(site,true).catch(()=>toast("Could not save the site status."));
  }
}
setInterval(refreshSites,30000);
document.addEventListener("visibilitychange",()=>{
  if(document.hidden)return;
  lastActivity=Date.now();
  refreshClock();
  refreshSites();
});
function connectivityChanged(){
  if(user&&!portal&&!review&&!invite&&showsSiteHealth())render();
}
window.addEventListener("online",connectivityChanged);
window.addEventListener("offline",connectivityChanged);
async function checkSite(site,automatic=false){
  if(!site)return;
  if(!navigator.onLine)return toast("Reconnect to check this site.");
  const {id,url}=site;
  const last=siteChecks.get(id);
  if(last?.url===url&&last.running)return;
  const state={url,running:true,automatic};
  siteChecks.set(id,state);
  try{
    const result=await probeSite(url);
    if(siteChecks.get(id)!==state||!navigator.onLine)return;
    const latest=data.sites.find(s=>s.id===id);
    if(latest?.url!==url||!shouldPublish(latest,result,automatic))return;
    state.unsaved=result;
    const ref=doc(db,"sites",id);
    await runTransaction(db,async tx=>{
      const current=(await tx.get(ref)).data();
      if(siteChecks.get(id)!==state||current?.url!==url)return;
      if(shouldPublish(current,result,automatic))tx.update(ref,{result,...stamp()});
    });
    state.unsaved=null;
  }finally{
    if(siteChecks.get(id)===state){
      state.running=false;
      state.time=navigator.onLine?Date.now():0;
      if((!automatic||state.unsaved||last?.unsaved)&&showsSiteHealth())updates.schedule("sites");
      if(automatic&&showsSiteHealth())queueMicrotask(refreshSites);
    }
  }
}
function newRoom(){
  const options=data.clients.filter(c=>c.active).sort((a,b)=>a.name.localeCompare(b.name)).map(c=>
    '<option value="'+escapeText(c.id)+'">'+escapeText(c.name+" · "+(c.username?"@"+c.username:c.email))+'</option>');
  if(!options.length)return toast("Enable portal access on a client profile to start a chat.");
  promptForm("Start Client Chat",'<label>Client<select required><option value="">Choose a Client</option>'+options.join("")+'</select></label><p>Open this client’s existing portal conversation.</p>',async id=>{
    if(!data.clients.some(c=>c.id===id&&c.active))throw Error("Portal access is disabled.");
    roomId=id;
    if(archiveOpen){archiveOpen=false;syncInbox();}
    render();
  },"Open Chat");
}
async function changeInvoice(id,revision,changes,details={}){
  const ref=doc(db,"invoices",id);
  return runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    if((snap.data()?.revision||0)!==revision) throw Error("Another team member changed this invoice. Close and reopen it before saving.");
    const previous=snap.data();
    await syncInvoiceItems(tx,{db,id,uid:user.uid,today,start:details.start},previous,changes);
    if(changes?.settlement){
      const inv=JSON.parse(previous.snapshot);
      const status=changes.settlement.status;
      audit(tx,{db,uid:user.uid},id,status==="paid"&&paymentState(previous)==="disputed"?"resolved":status,
        previous.clientId,inv.currency,amounts(inv).total,details.reference||"",details.fee||0);
    }
    if(!changes){tx.delete(ref);return;}
    const patch={...changes,revision:revision+1,...stamp()};
    if(snap.exists())tx.update(ref,patch);
    else tx.set(ref,{state:"draft",paidAt:null,...patch});
  });
}
async function withdrawInvoice(record){
  if(!confirm("Return "+record.invoice.number+" to draft? This removes it from the Client Portal and clears both signatures. Issue it again after editing."))return;
  await changeInvoice(record.id,record.revision,{state:"draft",studioSignature:deleteField(),clientSignature:deleteField()});
  $(".document-editor")?.remove();
  edit({...record,state:"draft",revision:record.revision+1,clientSignature:null,studioSignature:null});
}

function signingInfo(record){
  const progress=invoiceProgress(record,!!portal);
  const signatures={};
  for(const side of ["client","studio"]){
    const sig=record[side+"Signature"];
    if(sig)signatures[side]={image:sig.image,date:sig.signedAt?.toDate().toLocaleDateString()||"Saving…"};
  }
  return {...progress,signatures,state:record.state,revision:record.revision,paymentLabel:paymentLabel(record)};
}

function edit(record,proposal=false,client=null,{source,fromTemplate,contract,template}={}){
  const frame=document.createElement("iframe");
  frame.className="document-editor";
  frame.title=template?"Proposal Template Editor":proposal?"Proposal Editor":"Invoice Editor";
  const templateId=template&&(template.id||crypto.randomUUID());
  let revision=template?.revision||record?.revision||0;
  const issued=!proposal&&record&&record.state!=="draft";
  if(issued)frame.refreshInvoice=()=>{
    const latest=data.invoices.find(x=>x.id===record.id);
    if(!latest||latest.state==="draft"||latest.snapshot!==record.snapshot||latest.clientId!==record.clientId){
      frame.remove();
      return;
    }
    record=latest;
    frame.contentWindow?.editor?.refresh?.(signingInfo(record));
  };
  frame.onload=()=>{
    if(!frame.isConnected)return;
    const win=frame.contentWindow;
    win.editor={
      clients:portal||template?[]:data.clients.map(({name,email,id})=>({name,email,id})),
      clientId:record?.clientId||client?.id||"",
      payment:record?.state==="open"?(record.invoice.due<today()?"Unpaid · overdue":"Unpaid"):record?.state||"Draft",
      pickProducts:(currency,add)=>loadLibrary?.("products",()=>{
        if(frame.isConnected)pickProducts(context(),currency,add);
      }),
      saveProduct:(item,currency)=>productForm(context(),{...item,currency}),
      initial:record?structuredClone(record.invoice):null,
      reuse:source?reusableContent(source,fromTemplate):null,
      template:template?{title:template.title||"",existing:!!template.id}:null,
      proposal,
      contracts:proposal?templates(data).map(terms):[],
      previewContract:(template,offer)=>previewTemplate(context(),template,offer),
      contract:record?.contract||contract,
      contractInvoice:!!record?.contractId,
      scheduled:!!record?.planId,
      invoices:proposal?data.proposals.map(x=>({number:JSON.parse(x.snapshot).number})):data.invoices.map(x=>({number:x.invoice.number})),
      closeEditor:()=>{frame.remove();render();},
      readOnly:!!portal||!!issued,
      signing:issued?signingInfo(record):null,
      withdraw:issued&&!portal&&!record.contractId&&!record.planId&&!record.settlement?()=>withdrawInvoice(record):null,
      sign:async (image,version)=>{
        const {canSign,side}=invoiceProgress(record,!!portal);
        if(!canSign||record.revision!==version)throw Error("This invoice changed. Review it again before signing.");
        if(image.length>150000)throw Error("This signature is too large. Try a simpler signature or type your name.");
        await changeInvoice(record.id,version,{[side+"Signature"]:{image,uid:user.uid,signedAt:serverTimestamp()}});
        toast("Signature saved");
      },
      save:async (invoice,contract,title)=>{
        if(portal)throw Error("Read-only invoice.");
        if(proposal){
          if(!user)throw Error("Sign in again to save.");
          if(template){
            await writeTemplate(context(),templateId,revision,templateRecord(title,invoice,contract));
            revision++;
            documentTab="Templates";
            proposalId=null;
            section="Documents";
            return;
          }
          await prepareProposal(context(),invoice,revision,contract);
          documentTab="Proposals";
          revision++;
          proposalId=invoice.id;
          section="Documents";
          return;
        }
        if(!user || record?.state==="paid") throw Error("Reopen this invoice before editing.");
        if(!invoice.number.trim())throw Error("Enter an invoice number.");
        if(data.invoices.some(x=>x.id!==invoice.id && x.invoice.number.trim()===invoice.number.trim()))throw Error("That invoice number is already in use.");
        const snapshot=JSON.stringify(invoice);
        if(new Blob([snapshot]).size>700000)throw Error("This invoice is too large. Shorten the descriptions or simplify signatures.");
        const linked=data.clients.find(c=>c.id===invoice.clientId);
        if(record?.state==="open" && linked && linked.id!==record.clientId &&
          !confirm("Make this issued invoice visible in "+linked.name+"’s portal?"))throw Error("Link cancelled.");
        await changeInvoice(invoice.id,revision,{snapshot,clientId:invoice.clientId});
        revision++;
      }
    };
    const script=win.document.createElement("script");
    script.src=new URL("invoice.js"+editorQuery,location.href).href;
    win.document.body.append(script);
  };
  frame.srcdoc=editor.replace("invoice.css","invoice.css"+editorQuery);
  document.body.append(frame);
}
document.addEventListener("click",async e=>{
  const button=e.target.closest("[data-action]")||((section==="Overview"||section==="Needs Attention")&&overviewShortcut(e.target));
  if(!button || !user || invite || review)return;
  const {action,id}=button.dataset;
  const invoice=data.invoices.find(x=>x.id===id);
  button.disabled=true;
  try{
    if(action==="bill-receipt"&&invoice?.state==="paid")return await downloadReceipt(context(),invoice);
    if(portal&&action==="bill-review"&&invoice)return reviewPayment(context(),invoice);
    if(action==="bill-contact"&&portal&&invoice){
      section="Messages";render();
      const input=$("#compose textarea");
      if(input&&!input.value)input.value="I’d like to arrange payment for invoice "+invoice.invoice.number+". Please send me payment instructions.";
      input?.focus();return;
    }
    if(action==="contract-tab"&&section==="Documents"&&documentTabs.includes(id)){
      documentTab=id;
      render();
      return;
    }
    if(action==="signed-view"||action==="signed-download"){
      const lookup=()=>visibleContracts().find(p=>p.id===id);
      const record=lookup();
      if(!record)throw Error("This signed agreement is no longer available.");
      if(action==="signed-view")return showContract(context(),record);
      const previous=button.textContent;
      button.textContent="Preparing…";
      const errorBox=button.closest(".signed-view")?.querySelector('[role="alert"]');
      if(errorBox)errorBox.textContent="";
      try{
        const {downloadPDF}=await import(new URL("contract-pdf.js"+editorQuery,location.href).href);
        await downloadPDF(contractDocument(record,price),()=>user&&lookup()?.revision===record.revision);
      }catch(error){
        console.error(error);
        const message="Couldn’t download the contract. Reopen it and try again.";
        if(errorBox)errorBox.textContent=message;
        else toast(message);
      }finally{button.textContent=previous;}
      return;
    }
    if(portal){
      if(action==="change-password"&&section==="Settings"&&passwordSession){
        const client=data.clients.find(c=>c.id===portal&&c.active&&c.passwordUid===user.uid);
        if(client?.username)return passwordDialog({db,auth,account:user,client,escapeText,toast});
      }
      if(action==="toggle-notifications" && notifications && !notifications.error && !notifications.pending){
        const emailEnabled=!notifications.enabled;
        try{
          await setDoc(doc(db,"clients",portal,"preferences","notifications"),{emailEnabled,updated:serverTimestamp()});
          toast("Email preference saved.");
        }catch{toast("Couldn’t save your email preference. Please try again.");}
        if(section==="Settings")document.querySelector('[data-action="toggle-notifications"]')?.focus({preventScroll:true});
      }
      if(action==="site-access"&&clientPortals(data).some(s=>s.id===id)){
        selectedSite=id;
        section="Site Portal";
        render();window.scrollTo(0,0);
      }
      if(action==="edit"&&invoice)edit(invoice);
      if(action==="portal-autopay-all"){
        const options=data.billPlans.filter(p=>p.clientId===portal&&p.currency===id&&offerAutopay(payments,p))
          .sort((a,b)=>a.next.localeCompare(b.next)||a.id.localeCompare(b.id));
        if(options.length)checkout(context(),options[0],true,options.slice(1));
      }
      if(action==="portal-autopay"){
        const plan=data.billPlans.find(p=>p.id===id&&p.clientId===portal);
        if(offerAutopay(payments,plan))checkout(context(),plan,true);
      }
      if(action==="portal-methods"){
        billing.tab="Payment Methods";
        billing.currency=id;
        billing.queries.delete(billing.tab);
        selectSection("Billing");
        render();window.scrollTo(0,0);
      }
      if(action==="portal-nav"&&(portalSections.includes(id)||documentTabs.includes(id))){
        if(id===section&&id==="Site Portal")return;
        selectSection(id);
        selectedSite=button.dataset.site||"";
        render();window.scrollTo(0,0);
      }
      return;
    }
    if(action==="nav"&&(adminSections.includes(id)||documentTabs.includes(id))){
      if(id==="Clients"&&section!=="Clients")potentialClients=false;
      if(archiveOpen){archiveOpen=false;roomId=null;syncInbox();}
      if(id==="Billing"){billing.client="";billing.tab="Overview";}
      roomId=proposalId=clientId=null;
      selectSection(id);
      financeTab="Revenue";
      render();
      if(id==="Planning"||id==="Overview"||id==="Needs Attention"||button.closest(".overview-summary,.overview-lists,.task-page"))window.scrollTo(0,0);
    }
    if(action.startsWith("template-"))return await templateAction(context(),action,id);
    if(["contract-new","contract-preview","contract-edit","contract-copy"].includes(action))return editTemplate(context(),action,id);
    if(action==="directory-tab"&&section==="Clients"&&!clientId){
      potentialClients=id==="potential";
      render();
      $("#client-tabs [aria-pressed=true]").focus({preventScroll:true});
      return;
    }
    if(action==="file-request"&&section==="Clients"&&data.clients.some(c=>c.id===id))return showClient(id,"Files");
    if(action==="profile-overdue"&&section==="Clients"&&data.clients.some(c=>c.id===id))return showClient(id,"Overdue");
    if(action==="profile-tab"&&section==="Clients"&&clientId){
      clientTab=id;
      render();
      return;
    }
    if(action==="billing-client"){
      section="Billing";
      billing.client=id;
      billing.tab="Overview";
      roomId=clientId=null;
      render();window.scrollTo(0,0);return;
    }
    if(action==="finance-tab"){financeTab=id;render();return;}
    if(action==="report-chart"){reportView.chart=id;render();return;}
    if(action==="expense-client"){
      section="Revenue";financeTab="Expenses";clientId=roomId=null;
      Object.assign(filters,{search:"",client:id,billing:""});
      render();window.scrollTo(0,0);return;
    }
    if(action.startsWith("expense-")&&!expenseError){
      if(action==="expense-new"&&financeTab==="Revenue"){
        Object.assign(filters,{search:"",client:"",billing:""});
        financeTab="Expenses";render();
      }
      await expenseAction(expenseContext(),action,id);
      return;
    }
    if(action==="email-client"){
      recipientFromClient(data.clients.find(c=>c.id===id));
      section="Email";roomId=null;render();
    }
    if(action.startsWith("client-")||action==="asset-edit")await clientAction(context(),action,id);
    if(action==="site-access")openSiteAccess(context(),data.sites.find(s=>s.id===id));
    if(action.startsWith("proposal-"))await proposalAction(context(),action,id);
    if(action.startsWith("product-"))await productAction(context(),action,id);
    if(action==="create" || action==="edit")edit(invoice);
    if(action==="issue"){
      if(!data.clients.some(c=>c.id===invoice.clientId))return toast("Edit this invoice and select a client profile before issuing.");
      if(confirm("Issue "+invoice.invoice.number+" for both signatures? The client can sign through the Client Portal. No email will be sent."))
        await changeInvoice(id,invoice.revision,{state:"open"});
    }
    if(action==="withdraw-invoice")await withdrawInvoice(invoice);
    if(action==="pay-cash")return recordPayment(context(),invoice,"cash");
    if(action==="pay"||action==="reopen")return recordPayment(context(),invoice,action==="pay"?"paid":"open");
    if(action==="delete" && await confirmRemoval("invoice",[invoice.invoice.number,invoice.invoice.client].filter(Boolean).join(" · "),
      "This removes the invoice and its signatures from both dashboards."+(invoice.state==="paid"?" It also removes the payment from revenue and the profile items created by this payment.":"")+" Any linked proposal will remain.")){
      await changeInvoice(id,invoice.revision,null);
      toast("Invoice deleted");
    }
    if(action==="check-warning"){
      const site=data.sites.find(x=>x.id===id);
      button.querySelector("b").textContent="Checking…";
      try{await checkSite(site);}finally{button.querySelector("b").textContent="Check";}
    }
    if(action==="check"){button.textContent="Checking…";await checkSite(data.sites.find(x=>x.id===id));}
    if(action==="removeSite" && confirm("Remove this site from monitoring?"))await deleteDoc(doc(db,"sites",id));
    if(action==="newRoom")newRoom();
    if(action==="chat-inbox"||action==="chat-archived"){
      archiveOpen=action==="chat-archived";
      roomId=null;
      syncInbox();
      render();
    }
    if(action==="chat-archive"||action==="chat-restore"){
      if(!chatFolders(data).former.has(id))return toast("Only former clients’ chats can be archived.");
      const archived=action==="chat-archive";
      await updateDoc(doc(db,"rooms",id),{archived});
      if(section==="Messages"&&roomId===id){roomId=null;syncInbox();render();}
      toast(archived?"Chat archived":"Chat restored to inbox");
    }
    if(action==="room"){
      const fromOverview=section==="Overview"||section==="Needs Attention";
      section="Messages";roomId=id;
      if(id)archiveOpen=chatFolders(data).archived.has(id);
      syncInbox();render();
      if(fromOverview)window.scrollTo(0,0);
    }
  }catch(error){toast(error.message);}
  finally{button.disabled=false;if(action==="check")button.textContent="Check";}
});
