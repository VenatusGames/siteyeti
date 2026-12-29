import {build} from "esbuild";
import {copyFile,cp,mkdir,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
const local = process.argv.includes("--test");
const testAdmin = local ? (await readFile("firestore.rules","utf8")).match(/'([^'\s]+@[^'\s]+)'/)?.[1] : "";
if(local && !testAdmin)throw Error("Missing local emulator admin in firestore.rules");
const outdir = local ? "test-build" : "dist";
await mkdir(outdir,{recursive:true});
// Load the PDF engine and fonts only when someone requests a signed copy.
const license=await readFile("node_modules/pdfmake/LICENSE","utf8");
await build({entryPoints:["contract-pdf.js"],bundle:true,format:"esm",outdir,minify:true,banner:{js:"/*"+license+"*/"}});
await build({entryPoints:["app.js","invoice.js"], bundle:true, outdir, minify:true,
  loader:{".html":"text",".png":"dataurl"}, define:{EMULATOR_TEST:JSON.stringify(local),TEST_ADMIN:JSON.stringify(testAdmin)}});
for(const name of ["config.js","dashboard.css","invoice.css","site-portal.mjs","site-portal.md"]) await copyFile(name,outdir+"/"+name);
// Keep the editor markup embedded in app.js in sync with its separately cached files.
const revision=createHash("sha256");
for(const name of ["app.js","invoice.js","invoice.css","dashboard.css","contract-pdf.js"])revision.update(await readFile(outdir+"/"+name));
const version=revision.digest("hex").slice(0,12);
const html=await readFile("index.html","utf8");
await writeFile(outdir+"/index.html",html.replace("./app.js","./app.js?v="+version).replace("./dashboard.css","./dashboard.css?v="+version));
await cp("assets",outdir+"/assets",{recursive:true});
if (!local) {
  const repo="..";
  const git=(...args)=>execFileSync("git",["-C",repo,...args],{encoding:"utf8"}).trim();
  if(git("branch","--show-current")!=="portal" || git("rev-parse","--show-prefix")!=="")
    throw Error("Expected the portal branch in the parent directory. Local build is in dist.");
  for(const name of ["index.html","app.js","config.js","dashboard.css","invoice.js","invoice.css","contract-pdf.js","site-portal.mjs","site-portal.md",
    "assets/alpine.svg","assets/siteyeti.svg","assets/yeti-face.svg","assets/Fredoka-OFL.txt","assets/fredoka-latin.woff2"])
    await copyFile(outdir+"/"+name,repo+"/portal/"+name);
  console.log("Built the static dashboard at ../portal");
}
