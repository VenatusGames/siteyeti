// One-time enrollment of an existing published demo on this Windows PC.
// Read only the same public, password-encrypted record used by the viewer.
import {readFileSync} from "node:fs";
import {createInterface} from "node:readline/promises";
import {Writable} from "node:stream";
import {numberFor} from "./prepare.mjs";
import {packageInfo} from "./package.mjs";
import {openFiles,unlock} from "../welcome/format.js";
import {windowsVault} from "./vault.mjs";

async function connect() {
  const number=numberFor(process.argv[2] || "");
  const vault=windowsVault();
  const file=new URL("../demos/"+number+"/preview.bin",import.meta.url);
  const {version,payload}=packageInfo(readFileSync(file));
  if(vault.read(number,version))return console.log("Already connected.");
  const url="https://firestore.googleapis.com/v1/projects/siteyeti-327f1/databases/(default)/documents/demoAccess/"+number;
  const response=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error("Demo unavailable.");
  const {fields}=await response.json();
  if(!fields?.active?.booleanValue || fields.version.stringValue!==version)throw Error("Publish this version and set a password in the admin dashboard first.");
  if(!process.stdin.isTTY)throw Error("Run from an interactive terminal.");
  const muted=new Writable({write(chunk,encoding,done){done();}});
  const rl=createInterface({input:process.stdin,output:muted,terminal:true,historySize:0});
  process.stdout.write("Existing demo password (hidden): ");
  let key;
  try{
    const password=await rl.question("");
    key=await unlock({number,version},password,fields.wrapped.stringValue);
  }finally{rl.close();console.log();}
  await openFiles(number,key,new Uint8Array(payload));
  vault.write(number,version,new Uint8Array(key));
  console.log("Connected Demo #"+number+". Run npm run demo:sync to package pending edits.");
}
connect().catch(e=>{
  console.error(e.name==="OperationError"?"Could not unlock this version. Check the password.":e.message);
  process.exitCode=1;
});
