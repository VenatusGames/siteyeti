import {watch,readFileSync,existsSync,lstatSync,writeFileSync,mkdirSync,appendFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {demoNumbers,syncDemo} from "./sync.mjs";
import {windowsVault} from "./vault.mjs";

const root=resolve(process.argv.slice(2).find(arg=>!arg.startsWith("--")) || fileURLToPath(new URL("../",import.meta.url)));
const base=join(root,"demos");
const vault=windowsVault();
const recipient=readFileSync(new URL("./recipient.txt",import.meta.url),"utf8").trim();
if(lstatSync(base).isSymbolicLink())throw Error("Use a local demos directory.");
const pending=new Map();
let queue=Promise.resolve();
const once=process.argv.includes("--once");

const startup=process.argv.includes("--startup");
const home=join(process.env.LOCALAPPDATA,"siteYeti","DemoWatcher");
const runId=createHash("sha256").update(root.toLowerCase()).digest("hex").slice(0,12);
const statusFile=join(home,runId+".log");
function report(message) {
  const line=new Date().toISOString()+" "+message;
  console.log(line);
  if(startup)appendFileSync(statusFile,line+"\n");
}

if(!once){
  mkdirSync(home,{recursive:true});
  const marker=join(home,runId+".pid");
  if(existsSync(marker)){
    const pid=Number(readFileSync(marker,"utf8"));
    if(Number.isSafeInteger(pid)&&pid>0){
      try{
        process.kill(pid,0);
        console.log("This demo watcher is already running.");
        process.exit(0);
      }catch(e){if(e.code!=="ESRCH")throw e;}
    }
  }
  writeFileSync(marker,String(process.pid));
  if(startup)writeFileSync(statusFile,"");
}
function onDemoBranch() {
  let git=join(root,".git");
  if(!lstatSync(git).isDirectory())git=resolve(root,readFileSync(git,"utf8").trim().replace(/^gitdir: /,""));
  return readFileSync(join(git,"HEAD"),"utf8").trim()==="ref: refs/heads/demo";
}
function enqueue(number) {
  queue=queue.then(async()=>{
    if(!onDemoBranch())throw Error("Switch to the demo branch.");
    const result=await syncDemo(base,number,recipient,vault);
    report(number+" "+result);
  }).catch(e=>{
    report(number+" failed: "+(startup?"run npm run demo:sync for details":e.message));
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
    if(parts.some(p=>(p.startsWith(".")&&p!==".demoignore")||["source","original","node_modules"].includes(p.toLowerCase())))return;
    if(/^preview\.bin(?:\.|$)/i.test(parts[0]))return;
    schedule(number);
  });
  report("Watching for demo edits. Commit the updated preview.bin in GitHub Desktop.");
}
for(const n of demoNumbers(base))enqueue(n);
await queue;
