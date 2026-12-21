import {build} from "esbuild";
import {copyFile,cp,mkdir,readFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
const local = process.argv.includes("--test");
const testAdmin = local ? (await readFile("firestore.rules","utf8")).match(/'([^'\s]+@[^'\s]+)'/)?.[1] : "";
if(local && !testAdmin)throw Error("Missing local emulator admin in firestore.rules");
const outdir = local ? "test-build" : "dist";
await mkdir(outdir,{recursive:true});
await build({entryPoints:["app.js","invoice.js"], bundle:true, outdir, minify:true,
  loader:{".html":"text",".png":"dataurl"}, define:{EMULATOR_TEST:JSON.stringify(local),TEST_ADMIN:JSON.stringify(testAdmin)}});
for(const name of ["index.html","config.js","dashboard.css","invoice.css"]) await copyFile(name,outdir+"/"+name);
await cp("assets",outdir+"/assets",{recursive:true});
if (!local) {
  const repo="..";
  const git=(...args)=>execFileSync("git",["-C",repo,...args],{encoding:"utf8"}).trim();
  if(git("branch","--show-current")!=="dev" || git("rev-parse","--show-prefix")!=="")
    throw Error("Expected the dev branch in the parent directory. Local build is in dist.");
  for(const name of ["index.html","app.js","config.js","dashboard.css","invoice.js","invoice.css",
    "assets/alpine.svg","assets/siteyeti.svg","assets/yeti-face.svg","assets/Fredoka-OFL.txt","assets/fredoka-latin.woff2"])
    await copyFile(outdir+"/"+name,repo+"/dev/"+name);
  console.log("Built the static dashboard at ../dev");
}
