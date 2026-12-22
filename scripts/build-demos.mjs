import {mkdirSync, readFileSync, readdirSync, copyFileSync, writeFileSync, existsSync, lstatSync, unlinkSync} from "node:fs";
import {createHash} from "node:crypto";
import {isPreview} from "../welcome/format.js";

const root = new URL("../", import.meta.url);
const out = new URL("dist/", root);
mkdirSync(out, {recursive:true});
const numbers = [];
for (const item of readdirSync(new URL("demos/", root), {withFileTypes:true})) {
  if (!item.isDirectory() || !/^(?:00[1-9]|0[1-9]\d|[1-9]\d{2,5})$/.test(item.name)) continue;
  const file = new URL("demos/" + item.name + "/preview.bin", root);
  if (!existsSync(file)) continue;
  if (!lstatSync(file).isFile()) throw Error("Invalid demo file " + item.name);
  const bytes = readFileSync(file);
  if (!isPreview(bytes)) throw Error("Repack demo " + item.name + " before publishing.");
  const version = createHash("sha256").update(bytes).digest("hex").slice(0,16);
  const path = item.name + "-" + version + ".bin";
  writeFileSync(new URL(path, out), bytes);
  numbers.push({number:item.name, path, version, sealed:bytes.subarray(4,388).toString("base64")});
}
numbers.sort((a,b) => Number(a.number) - Number(b.number));
for (const name of readdirSync(out)) {
  if (/^\d{3,6}-[a-f0-9]{16}\.bin$/.test(name) && !numbers.some(demo => demo.path === name)) unlinkSync(new URL(name, out));
}
for (const name of ["siteyeti.svg","yeti-face.svg","fredoka-latin.woff2","Fredoka-OFL.txt","alpine.svg","style.css","format.js","app.js","preview.js"]) {
  copyFileSync(new URL("welcome/" + name, root), new URL(name, out));
}
const html = readFileSync(new URL("welcome/index.html", root), "utf8");
writeFileSync(new URL("catalog.json",out),JSON.stringify(numbers));
writeFileSync(new URL("index.html", out), html.replace("DEMO_LIST", JSON.stringify(numbers.map(({number,path,version})=>({number,path,version})))));
console.log("Prepared " + numbers.length + " encrypted previews.");
