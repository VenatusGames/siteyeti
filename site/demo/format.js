// Public-key encrypted package. Only the admin dashboard can issue password envelopes.
const encoder = new TextEncoder();
const magic = encoder.encode("SYD2");
export const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
export const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
export function isPreview(bytes) {
  return bytes.length > 416 && magic.every((value,i) => bytes[i] === value);
}
export async function pack(number, publicKey, files, contentKey = crypto.getRandomValues(new Uint8Array(32))) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const cipher = await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(number)}, key, encoder.encode(JSON.stringify(files)));
  const html = new TextDecoder().decode(decode(files["index.html"][1]));
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1].replace(/^\s*home\s*\|\s*/i,"").split("|")[0].replaceAll("&amp;","&").trim() || "";
  const recipient = await crypto.subtle.importKey("spki",decode(publicKey),{name:"RSA-OAEP",hash:"SHA-256"},false,["encrypt"]);
  const sealed = await crypto.subtle.encrypt({name:"RSA-OAEP",label:encoder.encode(number)}, recipient,
    encoder.encode(JSON.stringify({key:encode(contentKey),title:title.slice(0,52)})));
  return new Uint8Array(await new Blob([magic, sealed, iv, cipher]).arrayBuffer());
}
export async function openFiles(number, contentKey, bytes) {
  if (!isPreview(bytes)) throw Error("Invalid demo.");
  const key = await crypto.subtle.importKey("raw",contentKey,"AES-GCM",false,["decrypt"]);
  const data = await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(388,400),additionalData:encoder.encode(number)},key,bytes.slice(400));
  return JSON.parse(new TextDecoder().decode(data));
}
export async function unlock({number,version}, password, wrapped) {
  const bytes = decode(wrapped);
  const input = await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveKey"]);
  const key = await crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt:bytes.slice(0,16)},input,
    {name:"AES-GCM",length:256},false,["decrypt"]);
  return crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(16,28),additionalData:encoder.encode(number+"/"+version)},key,bytes.slice(28));
}
