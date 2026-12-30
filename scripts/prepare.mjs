import {createInterface} from "node:readline/promises";
import {lstatSync, readdirSync, readFileSync, writeFileSync, renameSync, mkdirSync, existsSync} from "node:fs";
import {join, extname} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {pack, isPreview} from "../welcome/format.js";

const demos = fileURLToPath(new URL("../demos/", import.meta.url));
const types = {
  html:"text/html", css:"text/css", js:"text/javascript", mjs:"text/javascript", json:"application/json",
  svg:"image/svg+xml", jpg:"image/jpeg", jpeg:"image/jpeg", png:"image/png", gif:"image/gif",
  webp:"image/webp", avif:"image/avif", ico:"image/x-icon", woff:"font/woff", woff2:"font/woff2",
  ttf:"font/ttf", otf:"font/otf", mp4:"video/mp4", webm:"video/webm", mp3:"audio/mpeg",
  ogg:"audio/ogg", wav:"audio/wav", pdf:"application/pdf", vtt:"text/vtt"
};
export function numberFor(input) {
  if (!/^\d{1,6}$/.test(input) || Number(input) === 0) throw Error("Use a demo number from 1 to 999999.");
  return String(Number(input)).padStart(3, "0");
}

export function collect(site) {
  const files = Object.create(null);
  const ignore = join(site,".demoignore");
  if (existsSync(ignore) && !lstatSync(ignore).isFile()) throw Error("Use a regular .demoignore file.");
  const skipped = new Set(existsSync(ignore) ? readFileSync(ignore,"utf8").split(/\r?\n/).map(s=>s.trim().toLowerCase()) : []);
  let size = 0;
  function visit(folder, prefix) {
    if (lstatSync(folder).isSymbolicLink()) throw Error("Do not include linked folders.");
    for (const item of readdirSync(folder, {withFileTypes:true})) {
      const name = item.name;
      if (name.startsWith(".") || ["original","source","preview.bin","node_modules","package.json","package-lock.json"].includes(name.toLowerCase())) continue;
      const path = join(folder, name), key = prefix + name;
      if (skipped.has(key.toLowerCase())) continue;
      if (item.isSymbolicLink()) throw Error("Remove the symlink " + key);
      if (item.isDirectory()) {
        visit(path, key + "/");
        continue;
      }
      const type = /^(.*-)?(license|ofl)\.txt$/i.test(name) ? "text/plain" : types[extname(name).slice(1).toLowerCase()];
      if (!item.isFile() || !type) continue;
      size += lstatSync(path).size;
      if (size > 64 * 1024 * 1024) throw Error("Reduce the static site to 64 MB before packing it for the browser.");
      files[key] = [type, readFileSync(path, "base64")];
    }
  }
  visit(site, "");
  if (!files["index.html"]) throw Error("Place index.html and its assets directly inside the site folder.");
  return files;
}
export async function prepare(input) {
  const number = numberFor(input);
  const folder = join(demos, number);
  if (lstatSync(folder).isSymbolicLink()) throw Error("Use a local demo folder.");
  const site = existsSync(join(folder,"index.html")) ? folder : join(folder,"site");
  const publicKey = readFileSync(new URL("./recipient.txt", import.meta.url),"utf8").trim();
  const contentKey = crypto.getRandomValues(new Uint8Array(32));
  const bytes = await pack(number, publicKey, collect(site), contentKey);
  if (!isPreview(bytes)) throw Error("Could not prepare demo.");
  if (process.platform==="win32") {
    const {windowsVault}=await import("./vault.mjs");
    const {packageInfo}=await import("./package.mjs");
    windowsVault().write(number, packageInfo(Buffer.from(bytes)).version, contentKey);
  }
  const target = join(folder, "preview.bin");
  writeFileSync(target + ".tmp", bytes, {flag:"wx"});
  renameSync(target + ".tmp", target);
}
async function prompt() {
  const rl = createInterface({input:process.stdin, output:process.stdout});
  try {
    const number = numberFor(process.argv[2] || (await rl.question("Demo number: ")).trim());
    const folder = join(demos, number);
    if (!existsSync(join(folder,"index.html")) && !existsSync(join(folder,"site","index.html"))) {
      mkdirSync(folder, {recursive:true});
      console.log("Copy the static website into " + folder + " and run this again.");
      return;
    }
    if (existsSync(join(folder,"preview.bin")) &&
        (await rl.question("Replace Demo #" + number + "? This rotates its key and requires setting the password again. For normal edits use Watch demos.cmd. [y/N] ")).trim().toLowerCase() !== "y") return;
    await prepare(number);
    console.log("Ready to commit: demos/" + number + "/preview.bin");
    console.log("After publishing, set the password under Demos at https://siteyeti.dev/portal/.");
  } finally { rl.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  prompt().catch(error => {console.error(error.message); process.exitCode = 1;});
}
