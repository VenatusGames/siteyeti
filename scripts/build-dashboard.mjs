import {copyFileSync, mkdirSync, readFileSync} from "node:fs";

// The Pages workflow mounts this branch's dist at /dev/ next to the last main build.
const source = new URL("../dev/",import.meta.url);
const output = new URL("../dist/",import.meta.url);
const app = readFileSync(new URL("app.js",source),"utf8");
if (app.includes("demo-siteyeti") || app.includes("127.0.0.1:8787")) throw Error("Refusing emulator bundle");
const config=readFileSync(new URL("config.js",source),"utf8");
if(process.env.GITHUB_REF_NAME&&process.env.GITHUB_REF_NAME!=="dev")throw Error("Sandbox requires dev");
if(!config.includes("window.siteYetiSandbox")||!config.includes('"projectId": "siteyeti-dev"')||
   !app.includes("siteYetiSandboxBilling")||!app.includes("/portal/")||
   /siteyeti-327f1|gmail\.googleapis\.com|pk_live_/.test(app+config))throw Error("Refusing mixed sandbox and production build");
mkdirSync(new URL("assets/",output),{recursive:true});
for (const file of [
  "index.html", "config.js", "app.js", "dashboard.css", "invoice.js", "invoice.css", "contract-pdf.js", "site-portal.mjs", "site-portal.md",
  "assets/alpine.svg", "assets/siteyeti.svg", "assets/yeti-face.svg",
  "assets/fredoka-latin.woff2", "assets/Fredoka-OFL.txt"
]) copyFileSync(new URL(file,source),new URL(file,output));
