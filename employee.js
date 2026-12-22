const $ = selector => document.querySelector(selector);
const login = $('#login'), desk = $('#desk'), panel = $('#panel'), alertBox = $('#feedback');
const code = new URLSearchParams(location.hash.slice(1)).get('invite');
let state, active='notifications', dirty=false;
const escape = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const dateLabel = date => new Date(date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
async function api(action,data={}){
  const response=await fetch('api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!response.headers.get('content-type')?.includes('application/json'))throw Error('The employee server is unavailable.');
  const result=await response.json();
  if(!response.ok)throw Error(result.error);
  return result;
}
function feedback(message='',error=false){
  alertBox.textContent=message;
  alertBox.hidden=!message;
  alertBox.classList.toggle('error',error);
  if(message)alertBox.scrollIntoView({block:'nearest'});
}
function leave(){
  return !dirty || confirm('Discard unpublished changes?');
}
window.addEventListener('beforeunload',event=>{
  if(dirty){event.preventDefault();event.returnValue=''}
});
desk.addEventListener('input',e=>{if(e.target.closest('#editor'))dirty=true});
function signedIn(data){
  state=data;
  $('#access').hidden=true;
  desk.hidden=$('#logout').hidden=false;
  $('#who').textContent=state.email;
  document.title='Website editor | DelGuerico’s';
  const tabs={notifications:'Notifications',...state.names,history:'Recent changes'};
  if(state.owner)tabs.team='Employee access';
  for(const [id,label] of Object.entries(tabs)){
    const button=document.createElement('button');
    button.textContent=label;
    button.dataset.tab=id;
    button.onclick=()=>{if(leave())openTab(id)};
    $('#tabs').append(button);
  }
  openTab(active);
}
function openTab(id){
  dirty=false;
  feedback();
  active=id;
  for(const button of document.querySelectorAll('[data-tab]')){
    button.classList.toggle('active',button.dataset.tab===active);
  }
  if(id==='notifications')return listNotices();
  if(id==='team')return access();
  if(id==='history'){
    panel.innerHTML='<div class="top"><h1>Recent changes</h1></div>'+(
      state.history.map(change=>'<div class="item"><div><strong>'+escape(change.change)+'</strong><small>'+escape(change.email)+' · '+new Date(change.at).toLocaleString()+'</small></div></div>').join('')||'No changes published yet.');
    return;
  }
  pageEditor(id);
}
const view=page=>'<a class="external" href="'+page+'.html" target="_blank" rel="noopener">View page ↗</a>';
function listNotices(){
  panel.innerHTML='<div class="top"><h1>Notifications</h1><button id="new" class="button">+ New notice</button></div>'+
    '<label>Search notices<input type="search" id="filter" placeholder="Title, message or date"></label><div id="items"></div>'+view('notifications');
  $('#new').onclick=()=>noticeEditor();
  function list(){
    const q=$('#filter').value.trim().toLowerCase();
    $('#items').innerHTML=state.content.notices.filter(n=>[n.title,n.body,n.date,dateLabel(n.date)].join(' ').toLowerCase().includes(q)).map(n=>
      '<button class="item" data-id="'+n.id+'"><div><small>'+dateLabel(n.date)+(n.featured?' · Homepage alert':'')+'</small><strong>'+escape(n.title)+'</strong></div><b>Edit</b></button>').join('')||'<p>No matching notices.</p>';
  }
  $('#items').onclick=event=>{
    const id=event.target.closest('button')?.dataset.id;
    if(id)noticeEditor(state.content.notices.find(n=>n.id===id));
  };
  $('#filter').oninput=list;
  list();
}
function noticeEditor(notice){
  feedback();
  panel.innerHTML='<div class="top"><h1>'+(notice?'Edit notice':'New notice')+'</h1>'+view('notifications')+'</div>'+
    '<form id="editor"><label>Notice date<input type="date" name="date" required value="'+(notice?.date||today())+'"><span class="hint">Published immediately. Notices appear in date order.</span></label>'+
    '<label>Title<input required name="title" maxlength="120" value="'+escape(notice?.title||'')+'"></label>'+
    '<label>Message<textarea required name="body" maxlength="10000" rows="7">'+escape(notice?.body||'')+'</textarea></label>'+
    '<label class="pin"><input type="checkbox" name="featured" '+(notice?.featured?'checked':'')+'>Show as the homepage alert</label>'+
    '<small>This replaces any previous homepage alert. The earlier notice stays in the archive.</small></form>';
  bindEditor(notice?'Publish changes':'Publish notice',notice?.id);
  panel.scrollIntoView({block:'start'});
}
function pageEditor(id){
  const labels=state.fields[id], values=state.content.pages[id];
  panel.innerHTML='<div class="top"><h1>'+escape(state.names[id])+'</h1>'+view(id)+'</div><form id="editor">'+
    Object.entries(labels).map(([label,{type}])=>{
      const value=escape(values[label]),name=' name="'+escape(label)+'"';
      let control;
      if(['heading','date','url'].includes(type)){
        control='<input required'+name+' type="'+(type==='heading'?'text':type)+'" maxlength="'+(type==='heading'?100:2000)+'" value="'+value+'">';
      }else{
        control='<textarea'+name+(type==='optional'?'':' required')+' rows="'+(type==='list'?6:3)+'" maxlength="2000">'+value+'</textarea>';
      }
      const hint={list:'Enter one item per line.',optional:'Optional. Leave blank to hide this section.',url:'Use an HTTPS link on buckscounty.gov.'}[type];
      return '<label>'+escape(label)+control+(hint?'<span class="hint">'+hint+'</span>':'')+'</label>';
    }).join('')+'</form>';
  bindEditor('Publish changes');
}
function bindEditor(buttonText,id){
  const form=$('#editor');
  form.insertAdjacentHTML('beforeend','<div class="controls-row"><button class="secondary" type="button" id="cancel">Cancel</button>'+
    (id?'<button id="remove" type="button" class="danger">Remove notice</button>':'')+
    '<button class="button" type="submit">'+buttonText+'</button></div>');
  $('#cancel').onclick=()=>{if(leave())openTab(active)};
  const page=active;
  async function publish(remove=false){
    const values=Object.fromEntries(new FormData(form));
    if(page==='notifications')values.featured=form.elements.featured.checked;
    if(remove&&!confirm('Remove this notice from the website?'))return;
    const version=state.version;
    desk.inert=true;
    try{
      state=await api('publish',{page,version,id,values,remove});
      openTab(page);
      feedback(remove?'Notice removed.':'Published. Your changes are on the website.');
      if(page==='notifications')alertBox.insertAdjacentHTML('beforeend',' '+view(page));
    }catch(err){feedback(err.message,true)}
    finally{desk.inert=false}
  }
  form.onsubmit=event=>{event.preventDefault();publish()};
  if(id)$('#remove').onclick=()=>publish(true);
}
function access(){
  panel.innerHTML='<div class="top"><h1>Employee access</h1></div>'+
    '<form id="invite"><label>Employee email<input type="email" name="email" required></label>'+
    '<div><button class="button">Create invitation link</button></div>'+
    '<small>Share the private link directly with this employee. It works once, only for this address, and expires in 24 hours. Creating another link for the same email cancels the previous one.</small>'+
    '<div id="invitation" hidden><label>Private invitation<input readonly></label><button type="button" class="secondary">Copy link</button></div></form>'+
    '<h2>Accounts</h2>'+state.team.map(person=>'<div class="item"><div>'+escape(person.email)+'<small>'+(person.owner?'Administrator':person.active?'Editor':'Access removed')+'</small></div>'+
      (!person.owner&&person.active?'<button class="danger" data-revoke="'+escape(person.email)+'">Revoke access</button>':'')+'</div>').join('');
  $('#invite').onsubmit=async event=>{
    event.preventDefault();
    feedback();
    $('#invitation').hidden=true;
    try{
      const {url}=await api('invite',{email:event.target.elements.email.value});
      $('#invitation input').value=url;
      $('#invitation').hidden=false;
    }catch(err){feedback(err.message,true)}
  };
  $('#invite input').oninput=()=>$('#invitation').hidden=true;
  $('#invitation button').onclick=async()=>{
    const input=$('#invitation input');
    input.select();
    try{await navigator.clipboard.writeText(input.value);feedback('Invitation copied.')}catch{feedback('Copy the selected link.')}
  };
  for(const button of panel.querySelectorAll('[data-revoke]'))button.onclick=async()=>{
    const email=button.dataset.revoke;
    if(!confirm('Revoke access and sign out '+email+'?'))return;
    try{state=await api('revoke',{email});access();feedback('Employee access removed.')}
    catch(err){feedback(err.message,true)}
  };
}
$('#logout').onclick=async()=>{
  if(!leave())return;
  try{await api('logout');dirty=false;location.replace('employee.html')}
  catch(err){feedback(err.message,true)}
};
login.onsubmit=async event=>{
  event.preventDefault();
  login.querySelector('button').disabled=true;
  try{
    const account=await api(code?'activate':'login',{...Object.fromEntries(new FormData(login)),code});
    login.reset();
    history.replaceState(null,'','employee.html');
    signedIn(account);
  }catch(err){login.querySelector('.feedback').textContent=err.message}
  finally{login.querySelector('button').disabled=false}
};
if(location.protocol==='file:'){
  location.replace('http://127.0.0.1:4317/employee.html'+location.hash);
}else if(code){
  login.querySelector('h1').textContent='Set up your account';
  $('#intro').textContent='Use your invited email and choose a password of at least 15 characters.';
  login.elements.password.autocomplete='new-password';
  login.elements.password.minLength=15;
  login.querySelector('button').textContent='Create account';
}else{
  api('session').then(signedIn).catch(err=>{
    if(err.message!=='Sign in to manage the site.')login.querySelector('.feedback').textContent='Employee service unavailable. Contact your website administrator.';
  });
}
