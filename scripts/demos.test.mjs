import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {readFileSync} from "node:fs";
import {numberFor} from "./prepare.mjs";
import {isPreview,openFiles,pack,unlock} from "../welcome/format.js";

test("only valid demo numbers become folder names",()=>{
  assert.equal(numberFor("2"),"002");
  assert.equal(numberFor("1234"),"1234");
  for(const invalid of ["0","000","../003","a3","", "1234567"]) assert.throws(()=>numberFor(invalid));
});

test("encrypted package contains no plain title and is bound to its demo number",async()=>{
  const {publicKey,privateKey}=generateKeyPairSync("rsa",{modulusLength:3072});
  const html="<title>Home | Private sample</title>";
  const files={"index.html":["text/html",Buffer.from(html).toString("base64")]};
  const bytes=await pack("003",publicKey.export({type:"spki",format:"der"}).toString("base64"),files);
  assert(isPreview(bytes));
  assert(!Buffer.from(bytes).includes("Private sample"));
  const seal=await crypto.subtle.importKey("pkcs8",privateKey.export({type:"pkcs8",format:"der"}),{name:"RSA-OAEP",hash:"SHA-256"},false,["decrypt"]);
  const data=await crypto.subtle.decrypt({name:"RSA-OAEP",label:Buffer.from("003")},seal,bytes.slice(4,388));
  const meta=JSON.parse(new TextDecoder().decode(data));
  assert.equal(meta.title,"Private sample");
  const content=Buffer.from(meta.key,"base64");
  assert.deepEqual(await openFiles("003",content,bytes),files);
  await assert.rejects(openFiles("004",content,bytes));
  bytes[bytes.length-1]^=1;
  await assert.rejects(openFiles("003",content,bytes));
});

test("only active packages prepared for the current number and version can open",async()=>{
  const params={number:"003",version:"1234567890abcdef"};
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const content=crypto.getRandomValues(new Uint8Array(32));
  const input=await crypto.subtle.importKey("raw",Buffer.from("example only"),"PBKDF2",false,["deriveKey"]);
  const key=await crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt},input,
    {name:"AES-GCM",length:256},false,["encrypt"]);
  const sealed=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:Buffer.from("003/"+params.version)},key,content);
  const wrapped=Buffer.concat([salt,iv,Buffer.from(sealed)]).toString("base64");
  assert.deepEqual(new Uint8Array(await unlock(params,"example only",wrapped)),content);
  await assert.rejects(unlock(params,"wrong",wrapped));
  await assert.rejects(unlock({...params,version:"0000000000000000"},"example only",wrapped));
  await assert.rejects(unlock({...params,number:"002"},"example only",wrapped));
  const recipient=readFileSync(new URL("./recipient.txt",import.meta.url),"utf8");
  assert.equal(Buffer.from(recipient,"base64").length,422);
});

import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {syncDemo} from "./sync.mjs";
import {packageInfo} from "./package.mjs";

test("edits update only the encrypted payload, keeping the password version and avoiding no-op rebuilds",async t=>{
  const root=mkdtempSync(join(tmpdir(),"siteyeti-demo-test-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const number="004", folder=join(root,number), web=join(folder,"site"), file=join(folder,"preview.bin");
  mkdirSync(join(web,"source"),{recursive:true});
  writeFileSync(join(web,"source","private.json"),"{}");
  writeFileSync(join(web,"review.csv"),"admin");
  writeFileSync(join(web,"internal.html"),"not a demo");
  writeFileSync(join(web,".demoignore"),"internal.html\n");
  writeFileSync(join(web,"index.html"),"<title>Sample</title>");
  const keys=new Map(),vault={
    read:(n,v)=>keys.get(n+v),write:(n,v,k)=>keys.set(n+v,k)
  };
  const recipient=readFileSync(new URL("./recipient.txt",import.meta.url),"utf8").trim();
  const sync=()=>syncDemo(root,number,recipient,vault);
  await sync();
  const initial=readFileSync(file), first=packageInfo(initial);
  assert.equal(first.version,first.hash);
  assert.equal(await sync(),"unchanged");
  assert.deepEqual(initial,readFileSync(file));
  writeFileSync(join(web,"style.css"),"body { color: tomato }");
  assert.equal(await sync(),"updated");
  const updated=readFileSync(file), next=packageInfo(updated);
  assert.notEqual(first.hash,next.hash);
  assert.equal(first.version,next.version);
  assert.equal(keys.size,1);
  const webFiles=await openFiles(number,vault.read(number,first.version),new Uint8Array(next.payload));
  assert.deepEqual(Object.keys(webFiles).sort(),["index.html","style.css"]);
  assert(!updated.includes("tomato"));
  assert.equal(await sync(),"unchanged");
  keys.clear();
  writeFileSync(join(web,"style.css"),"body { color: blue }");
  await assert.rejects(sync(),/Missing local demo key/);
  assert.deepEqual(readFileSync(file),updated);
});
