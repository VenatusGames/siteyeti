import {watch,readFileSync,existsSync,lstatSync} from "node:fs";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {demoNumbers,syncDemo} from "./sync.mjs";
import {windowsVault} from "./vault.mjs";

const root=resolve(process.argv.slice(2).find(arg=>arg!=="--once") || fileURLToPath(new URL("../",import.meta.url)));
const base=join(root,"demos");
const vault=windowsVault();
const recipient=readFileSync(new URL("./recipient.txt",import.meta.url),"utf8").trim();
if(lstatSync(base).isSymbolicLink())throw Error("Use a local demos directory.");
const pending=new Map();
let queue=Promise.resolve();
const once=process.argv.includes("--once");

function onDemoBranch() {
  let git=join(root,".git");
  if(!lstatSync(git).isDirectory())git=resolve(root,readFileSync(git,"utf8").trim().replace(/^gitdir: /,""));
  return readFileSync(join(git,"HEAD"),"utf8").trim()==="ref: refs/heads/demo";
}
function enqueue(number) {
  queue=queue.then(async()=>{
    if(!onDemoBranch())throw Error("Switch to the demo branch.");
    const result=await syncDemo(base,number,recipient,vault);
    console.log(new Date().toISOString(),number,result);
  }).catch(e=>{
    console.error(new Date().toISOString(),number,e.message);
    if(once)process.exitCode=1;
  });
}
function schedule(number) {
  clearTimeout(pending.get(number));
  pending.set(number,setTimeout(()=>{
    pending.delete(number);
    if(existsSync(join(base,number)))enqueue(number);
  },2000));
}

if(!once){
  watch(base,{recursive:true},(event,path)=>{
    if(!path){for(const n of demoNumbers(base))schedule(n);return;}
    const [number,...parts]=path.split(/[\\/]/);
    if(!/^(?:00[1-9]|0[1-9][0-9]|[1-9][0-9]{2,5})$/.test(number))return;
    if(parts.some(p=>p.startsWith(".")||["source","original","node_modules"].includes(p.toLowerCase())))return;
    if(/^preview\.bin(?:\.|$)/i.test(parts[0]))return;
    schedule(number);
  });
  console.log("Watching for demo edits. Commit the updated preview.bin in GitHub Desktop.");
}
for(const n of demoNumbers(base))enqueue(n);
await queue;
