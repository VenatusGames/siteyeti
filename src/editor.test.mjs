import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

test('employee publishing, revocation and persistence', async t=>{
  const data=mkdtempSync(join(tmpdir(),'dg-test-'));
  const origin='http://127.0.0.1:4329';
  let server;
  async function start(){
    server=spawn(process.execPath,[fileURLToPath(new URL('server.mjs',import.meta.url))],{
      env:{...process.env,DG_DATA:data,PORT:'4329',DG_EXPORT:'0',SITE_ORIGIN:origin},windowsHide:true
    });
    for await (const info of server.stdout)if(String(info).includes('Website ready'))return;
    throw Error('Test server unavailable');
  }
  async function stop(){
    if(server.exitCode===null){const exit=once(server,'exit');server.kill();await exit}
  }
  t.after(stop);
  await start();
  const code=readFileSync(join(data,'first-login.html'),'utf8').match(/invite=(\w+)/)[1];
  const password=randomBytes(24).toString('hex');
  function client(){
    let cookie='';
    return async(action,data={},status=200)=>{
      const result=await fetch(origin+'/api/'+action,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(data)});
      assert.equal(result.status,status,action);
      if(result.headers.has('set-cookie'))cookie=result.headers.get('set-cookie').split(';')[0];
      return result.json();
    };
  }
  const owner=client(), employee=client(), guest=client();
  await guest('publish',{},401);
  await owner('activate',{code,email:'admin@example.org',password});
  const email='editor@example.org';
  const invitation=await owner('invite',{email});
  const args={email,code:invitation.url.split('=')[1],password};
  await guest('activate',{...args,email:'other@example.org'},400);
  let state=await employee('activate',args);
  await guest('activate',args,400);
  await employee('invite',{email:'other@example.org'},403);
  const publish={version:state.version,page:'notifications',values:{date:'2026-12-25',title:'Sample <test>',body:'New notice',featured:true}};
  state=await employee('publish',publish);
  await employee('publish',publish,409);
  const get=async path=>(await fetch(origin+'/'+path)).text();
  assert.match(await get(''),/Sample &lt;test&gt;/);
  assert.match(await get('notifications.html'),/New notice/);
  const services=state.content.pages.services;
  services['Trash description']='Test service';
  state=await employee('publish',{version:state.version,page:'services',values:services});
  assert.match(await get('services.html'),/Test service/);
  const page='recycling-guidelines';
  const values=state.content.pages[page];
  values['Accepted materials']='Paper\nTin';
  state=await employee('publish',{version:state.version,page,values});
  assert.match(await get(page+'.html'),/<li>Paper<\/li><li>Tin<\/li>/);
  await employee('publish',{version:state.version,page:'payment',values:{}},400);
  await owner('revoke',{email});
  await employee('session',{},401);
  await employee('login',{email,password},401);
  await stop();
  await start();
  assert.match(await get('services.html'),/Test service/);
  await owner('login',{email:'admin@example.org',password});
  await owner('publish',{version:state.version,page:'notifications',id:state.content.notices[0].id,remove:true});
  assert.doesNotMatch(await get(''),/Sample &lt;test&gt;/);
  await owner('logout');
  await owner('session',{},401);
});
