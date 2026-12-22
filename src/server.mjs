import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { db, readContent, root, privateDir } from './storage.mjs';
import { exportSite } from './build.mjs';
import { render, fields, names } from './render.mjs';

const port=Number(process.env.PORT||4317);
const origin=new URL(process.env.SITE_ORIGIN||'http://127.0.0.1:'+port);
const secure=origin.protocol==='https:';
if(!secure && origin.origin!=='http://127.0.0.1:'+port) throw Error('Use HTTPS for a public site.');
const sessions=new Map(), attempts=new Map();
const token=()=>randomBytes(32).toString('hex');
const digest=value=>createHash('sha256').update(value).digest('hex');
const derive=(password,salt)=>promisify(scrypt)(password,salt,64,{N:131072,r:8,p:1,maxmem:160*1024*1024});
const query=sql=>db.prepare(sql);
const staff=email=>query('SELECT * FROM staff WHERE email=?').get(email);
const sessionLife=8*3600*1000;
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const clean=(value,max=2000,optional=false)=>{
  if(typeof value!=='string'||value.length>max||(!optional&&!value.trim())) fail('Check the required fields and text lengths.');
  return value.trim();
};
function emailOf(value){
  const email=clean(value,254).toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Enter a valid email address.');
  return email;
}
function invite(email,owner=false){
  const key=token();
  query('DELETE FROM invitations WHERE email=? OR expires<?').run(email,Date.now());
  query('INSERT INTO invitations VALUES(?,?,?,?)').run(digest(key),email,+owner,Date.now()+86400000);
  return origin.origin+'/employee.html#invite='+key;
}
if(!query('SELECT 1 FROM staff WHERE owner=1 LIMIT 1').get()){
  const url=invite('',true);
  const path=resolve(privateDir,'first-login.html');
  writeFileSync(path,'<!doctype html><meta name="referrer" content="no-referrer"><title>DelGuerico’s setup</title><body style="font:20px system-ui;margin:10%"><h1>DelGuerico’s</h1><p>This private link sets up the first website administrator. It expires after 24 hours or when the server restarts.</p><a href="'+url+'">Set up my administrator account →</a></body>',{mode:0o600});
  console.log('Private first login file:',path);
}
let state=readContent();
let pages=render(state.content);
const saveFiles=process.env.DG_EXPORT!=='0';
if(saveFiles)exportSite(pages);
const mime={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',jpg:'image/jpeg',webp:'image/webp',svg:'image/svg+xml',woff2:'font/woff2',ttf:'font/ttf'};
function validDate(date){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)fail('Check the date.');
  return date;
}
function publish(body,user){
  if(body.version!==state.version)fail('Another employee published changes. Reload before editing again.',409);
  const {page,values}=body;
  const data=structuredClone(state.content);
  let label;
  if(page==='notifications'){
    const rows=data.notices;
    const existing=rows.findIndex(n=>n.id===body.id);
    if((body.id || body.remove) && existing<0)fail('Notice not found.',404);
    if(body.remove){
      label='Removed '+rows.splice(existing,1)[0].title;
    }else{
      const notice={id:existing<0?randomUUID():rows[existing].id,date:validDate(values.date),title:clean(values.title,120),body:clean(values.body,10000),featured:values.featured===true};
      if(notice.featured)rows.forEach(n=>n.featured=false);
      if(existing<0)rows.unshift(notice);else rows[existing]=notice;
      rows.sort((a,b)=>b.date.localeCompare(a.date));
      label='Published '+notice.title;
    }
  }else{
    if(!Object.hasOwn(fields,page))fail('Unknown page.');
    for(const [name,field] of Object.entries(fields[page])){
      const text=clean(values[name],field.type==='heading'?100:2000,field.type==='optional');
      if(field.type==='date')validDate(text);
      if(field.type==='url'){
        let url;
        try{url=new URL(text)}catch{fail('Check the county link.')}
        if(url.protocol!=='https:'||!['buckscounty.gov','www.buckscounty.gov'].includes(url.hostname)||url.username||url.password)fail('Use an HTTPS link to Bucks County.');
      }
      data.pages[page][name]=text;
    }
    label='Updated '+names[page];
  }
  const next=render(data);
  const version=state.version+1;
  query('INSERT INTO revisions VALUES(?,?,?,?,?)').run(version,user.email,Date.now(),label,JSON.stringify(data));
  pages=next;
  state={version,content:data};
  if(saveFiles)try{exportSite(pages)}catch(e){console.error('Static export failed',e.message)}
}
function dashboard(user){
  const history=query('SELECT at,change,email FROM revisions ORDER BY version DESC LIMIT 5').all();
  const team=user.owner?query('SELECT email,active,owner FROM staff ORDER BY email').all():[];
  return {...state,fields,names,email:user.email,owner:!!user.owner,team,history};
}
function throttle(key,limit){
  const now=Date.now();
  const row=attempts.get(key);
  if(!row||row.until<now)attempts.set(key,{until:now+600000,count:1});
  else if(++row.count>limit)fail('Too many attempts. Try again in 10 minutes.',429);
}
setInterval(()=>{
  for(const [k,row] of attempts)if(row.until<Date.now())attempts.delete(k);
  for(const [k,row] of sessions)if(row.until<Date.now())sessions.delete(k);
},60000).unref();
let hashing=0;
const cookieName=secure?'__Host-dg':'dg';
const cookie='; Path=/; HttpOnly; SameSite=Strict'+(secure?'; Secure':'');
async function api(req,res,path){
  if(req.method!=='POST'||req.headers.origin!==origin.origin||req.headers['content-type']!=='application/json')fail('Invalid request.',403);
  let size=0,parts=[];
  for await(const part of req){
    if((size+=part.length)>131072)fail('Request too large.',413);
    parts.push(part);
  }
  let body;
  try{body=JSON.parse(Buffer.concat(parts))}catch{fail('Invalid JSON.')}
  if(!body||typeof body!=='object')fail('Invalid request.');
  const sid=(req.headers.cookie||'').split('; ').find(s=>s.startsWith(cookieName+'='))?.split('=')[1];
  if(path==='logout'){
    sessions.delete(sid);
    res.setHeader('Set-Cookie',cookieName+'=; Max-Age=0'+cookie);
    return {};
  }
  if(path==='login'||path==='activate'){
    throttle('all',80);
    const email=emailOf(body.email);
    throttle(email,10);
    const password=body.password;
    if(typeof password!=='string'||password.length>256||!password)fail('Enter your password.');
    if(hashing>=2)fail('Please retry in a moment.',429);
    const account=staff(email);
    const activate=path==='activate';
    const code=activate?digest(clean(body.code,64)):'';
    const invitation=activate?query('SELECT * FROM invitations WHERE token=? AND expires>?').get(code,Date.now()):null;
    if(activate){
      if(!invitation||(invitation.email&&invitation.email!==email)||account?.active)fail('Check your invitation link and email address.');
      if(password.length<15)fail('Choose a password of at least 15 characters.');
    }
    const [salt,stored]=!activate&&account?account.hash.split(':'):[token(),''];
    let key;
    hashing++;
    try{key=await derive(password,salt)}finally{hashing--}
    if(activate){
      db.exec('BEGIN IMMEDIATE');
      try{
        if(staff(email)?.active||!query('DELETE FROM invitations WHERE token=? AND expires>?').run(code,Date.now()).changes)fail('Invitation unavailable.');
        query('INSERT OR REPLACE INTO staff VALUES(?,?,?,1)').run(email,salt+':'+key.toString('hex'),invitation.owner);
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e}
    }else if(!account?.active||!timingSafeEqual(key,Buffer.from(stored,'hex'))||staff(email)?.hash!==account.hash||!staff(email)?.active)fail('Check your email and password.',401);
    attempts.delete(email);
    sessions.delete(sid);
    const fresh=token();
    sessions.set(fresh,{email,until:Date.now()+sessionLife});
    res.setHeader('Set-Cookie',cookieName+'='+fresh+cookie);
    return dashboard(staff(email));
  }
  const session=sessions.get(sid);
  const user=session&&staff(session.email);
  if(!user?.active||session.until<Date.now())fail('Sign in to manage the site.',401);
  if(path==='publish'){
    if(!body.values&&!body.remove)fail('Missing form.');
    publish(body,user);
  }else if(path==='invite'||path==='revoke'){
    if(!user.owner)fail('Administrator access required.',403);
    const email=emailOf(body.email);
    if(path==='invite'){
      if(staff(email)?.active)fail('This account already has access.');
      return {url:invite(email)};
    }
    query('UPDATE staff SET active=0 WHERE email=? AND owner=0').run(email);
    query('DELETE FROM invitations WHERE email=?').run(email);
    for(const [key,value] of sessions)if(value.email===email&&email!==user.email)sessions.delete(key);
  }else if(path!=='session')fail('Unknown request.',404);
  return dashboard(user);
}
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
  try{
    if(req.headers.host!==origin.host)fail('Invalid host.',403);
    const path=new URL(req.url,origin).pathname.slice(1)||'index.html';
    if(path.startsWith('api/')){
      res.setHeader('Content-Type','application/json');
      return res.end(JSON.stringify(await api(req,res,path.slice(4))));
    }
    if(!['GET','HEAD'].includes(req.method))fail('Method not allowed.',405);
    if(Object.hasOwn(pages,path)){
      res.setHeader('Content-Type',mime.html);
      return res.end(pages[path]);
    }
    if(!['style.css','site.js','employee.html','employee.css','employee.js'].includes(path)&&!/^assets\/[a-zA-Z0-9_-]+\.(webp|jpg|ttf|woff2|svg)$/.test(path))fail('Page not found.',404);
    if(path.startsWith('assets/'))res.setHeader('Cache-Control','public,max-age=3600');
    res.setHeader('Content-Type',mime[path.split('.').pop()]);
    res.end(readFileSync(resolve(root,path)));
  }catch(e){
    res.statusCode=e.status||500;
    if(!e.status)console.error(e.message);
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({error:e.status?e.message:'Could not complete this request.'}));
  }
});
server.listen(port,'127.0.0.1',()=>console.log('Website ready at '+origin.origin));
