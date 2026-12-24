import test from "node:test";
import assert from "node:assert/strict";
import {accountId,createSitePortal} from "./site-portal.mjs";

const site="abcde12345abcde12345",scope="aaaabbbb-1234-abcd-9999-111122223333";
const key="eeeebbbb-1234-abcd-9999-111122223333";
const config="siteyeti-327f1:"+site+":"+scope+":test-key";
const portal=createSitePortal(config);

test("connection and token validation fails closed",async()=>{
  for(const code of ["",config+":extra",config.replace(site,"../user"),config.replace(scope,"unknown")])
    assert.throws(()=>createSitePortal(code));
  for(const token of ["",null,"a".repeat(64)+":","b".repeat(64)+":two words"])
    await assert.rejects(portal.verify(token),{status:401});
});

test("employee login and protected reads recheck the exact site and account",async t=>{
  const email="person@example.org",id=await accountId(email);
  assert.equal(id,await accountId("  PERSON@Example.org "));
  let revoked=false,reads=0,returnedEmail=email;
  const field=stringValue=>({stringValue});
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(url.startsWith("https://identitytoolkit.googleapis.com/")){
      assert.equal(JSON.parse(options.body).email,key+"@"+scope+".staff.siteyeti.invalid");
      return Response.json({idToken:"test.token.value",expiresIn:"3600",refreshToken:"never-expose"});
    }
    assert(url.includes("/sites/"+site+"/portals/"+scope+"/"));
    if(options.headers){
      assert.equal(options.headers.Authorization,"Bearer test.token.value");
      reads++;
      if(revoked)return new Response(null,{status:403});
    }
    if(url.endsWith("/keys/"+id))return Response.json({fields:{key:field(key)}});
    assert(url.endsWith("/accounts/"+id)&&options.headers);
    return Response.json({fields:{email:field(returnedEmail),uid:field("employee"),key:field(key)}});
  });
  const login=await portal.signIn(email,"test password");
  assert.equal(login.uid,"employee");
  assert.equal(login.refreshToken,undefined);
  assert(login.expiresAt>Date.now());
  assert.deepEqual(await portal.verify(login.token),{email,uid:"employee"});
  assert.equal(reads,4);
  returnedEmail="another@example.org";
  await assert.rejects(portal.verify(login.token),{status:401});
  returnedEmail=email;
  revoked=true;
  await assert.rejects(portal.verify(login.token),{status:401});
});
