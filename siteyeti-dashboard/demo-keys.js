// The public catalog holds only the RSA-encrypted key and label for each package.
const encoder = new TextEncoder();
const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
export async function readDemoKey(secret, {number, sealed}) {
  const recipient = await crypto.subtle.importKey("pkcs8",decode(secret),{name:"RSA-OAEP",hash:"SHA-256"},false,["decrypt"]);
  const data = await crypto.subtle.decrypt({name:"RSA-OAEP",label:encoder.encode(number)},recipient,decode(sealed));
  return JSON.parse(new TextDecoder().decode(data));
}
export async function demoAccess({number,version}, contentKey, password) {
  if (!password.trim()) throw Error("Enter a password.");
  const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
  const input=await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveKey"]);
  const key=await crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt},input,
    {name:"AES-GCM",length:256},false,["encrypt"]);
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(number+"/"+version)},key,decode(contentKey));
  return {version,active:true,wrapped:btoa(String.fromCharCode(...salt,...iv,...new Uint8Array(cipher)))};
}
