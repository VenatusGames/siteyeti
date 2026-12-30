import {existsSync, lstatSync, readFileSync, readdirSync, writeFileSync, renameSync} from "node:fs";
import {join} from "node:path";
import {collect, numberFor} from "./prepare.mjs";
import {digest,packageInfo,pinVersion} from "./package.mjs";
import {openFiles,pack} from "../welcome/format.js";

export function sourceAt(folder) {
  if (lstatSync(folder).isSymbolicLink()) throw Error("Linked demo folders are unsupported.");
  const site = existsSync(join(folder,"index.html")) ? folder : join(folder,"site");
  return existsSync(join(site,"index.html")) ? site : null;
}

export function demoNumbers(base) {
  return readdirSync(base,{withFileTypes:true}).filter(f=>f.isDirectory() &&
    /^(?:00[1-9]|0[1-9][0-9]|[1-9][0-9]{2,5})$/.test(f.name)).map(f=>f.name);
}

export function fingerprint(files) {
  return digest(JSON.stringify(Object.entries(files).sort(([a],[b])=>a<b?-1:a>b?1:0)));
}

// Source and recipient are local. Do not fetch credentials, stage changes,
// or regenerate an existing package with a new access key behind the user's back.
export async function syncDemo(base, number, recipient, vault) {
  number = numberFor(number);
  const folder = join(base,number);
  const source = sourceAt(folder);
  if (!source) return "no source";
  const target = join(folder,"preview.bin");
  const files = collect(source);
  const before = fingerprint(files);
  let key, version, original;
  if (existsSync(target)) {
    if (!lstatSync(target).isFile()) throw Error("Expected a regular preview file.");
    original = readFileSync(target);
    const info = packageInfo(original);
    version = info.version;
    key = await vault.read(number, version);
    if (!key) throw Error("Missing local demo key. Restore access or prepare a fresh version manually.");
    const previous = await openFiles(number,key,new Uint8Array(info.payload));
    if (fingerprint(previous) === before) return "unchanged";
  } else {
    key = crypto.getRandomValues(new Uint8Array(32));
  }
  const payload = Buffer.from(await pack(number,recipient,files,key));
  const bytes = version ? pinVersion(version,payload) : payload;
  if (!version) await vault.write(number,packageInfo(payload).version,key);
  if (fingerprint(collect(source)) !== before) throw Error("Source changed during build. Retry.");
  if (original ? !existsSync(target) || !original.equals(readFileSync(target)) : existsSync(target))
    throw Error("Demo changed during build. Retry.");
  const temp = target+"."+crypto.randomUUID()+".tmp";
  writeFileSync(temp,bytes,{flag:"wx"});
  renameSync(temp,target);
  return original ? "updated" : "created (set password after publication)";
}
