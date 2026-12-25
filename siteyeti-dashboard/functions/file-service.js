// Only the authenticated HTTP function touches the private object store.
// Count reservations before I/O. A failed transfer consumes budget conservatively.
export const limits={size:25000000,upload:2000000000,download:750000000,files:600,downloads:3000};
const day=86400000;
export class TransferError extends Error {
  constructor(status,message){super(message);this.status=status;}
}
function check(ok,status=403,message="File access denied."){
  if(!ok)throw new TransferError(status,message);
}
export function reserve(usage={},direction,size){
  const count=direction==="upload"?"files":"downloads";
  const bytes=(usage[direction]??0)+size,items=(usage[count]??0)+1;
  check(Number.isSafeInteger(size)&&size>0&&size<=limits.size,400,"Files must be between 1 byte and 25 MB.");
  check(bytes<=limits[direction]&&items<=limits[count],429,"Monthly transfer limit reached. Please contact siteYeti.");
  return {...usage,[direction]:bytes,[count]:items};
}
export function fileAccess(user,client,admins){
  const provider=user?.firebase?.sign_in_provider;
  const google=provider==="google.com"&&user.email_verified===true&&!!user.email;
  if(google&&admins.includes(user.email))return "team";
  if(client?.active===true&&((google&&user.email===client.email)||
    (provider==="password"&&user.uid&&client.passwordUid===user.uid)))return "client";
  return "";
}
export async function transfer({db,bucket,admins,clock=Date.now},user,{action,clientId,id,name,bytes}){
  const valid=x=>typeof x==="string"&&/^[A-Za-z0-9]{20}$/.test(x);
  const upload=action==="upload",download=action==="download";
  check(valid(clientId)&&(upload&&!id||valid(id))&&["upload","download","request","withdraw"].includes(action),400,"Invalid transfer.");
  const profile=db.doc("clients/"+clientId);
  const original=id?db.doc("clientFiles/"+id):null;
  const fresh=upload?db.collection("clientFiles").doc():null;
  if(upload){
    check(typeof name==="string"&&name.length<=180&&!/[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name)&&
      /\.(png|jpe?g|gif|webp|avif|svg|ico|pdf|zip|ai|eps|psd|tiff?|mp4|mov|docx?|xlsx?|pptx?|txt|csv)$/i.test(name),400,"Unsupported name or type. Use a ZIP for other formats.");
    check(Buffer.isBuffer(bytes),400,"Missing file.");
  }
  const path=ref=>"deliveries/"+clientId+"/"+ref.id;
  async function validate(tx,now){
    const client=(await tx.get(profile)).data();
    const role=fileAccess(user,client,admins);
    check(client&&role&&(download||role===(action==="request"?"client":"team")));
    if(!original)return;
    const file=(await tx.get(original)).data();
    check(file&&file.clientId===clientId&&file.status==="shared");
    if(download)check(now<file.expiresAt,410,"This file expired. Request another copy.");
    if(action==="request")check(now>=file.expiresAt,409,"This file is still available.");
    if(upload)check(file.requested,409,"Another admin handled this request.");
    return file;
  }
  const record=await db.runTransaction(async tx=>{
    const now=clock(),file=await validate(tx,now);
    if(action==="request"){
      if(!file.requested)tx.update(original,{requested:true,requestedAt:now});
    }else if(action==="withdraw"){
      tx.update(original,{status:"withdrawn",requested:false});
    }else{
      const counter=db.doc("fileUsage/"+new Date(now).toISOString().slice(0,7));
      const usage=(await tx.get(counter)).data();
      tx.set(counter,reserve(usage,action,upload?bytes.length:file.size));
    }
    return file;
  });
  if(download){
    const [data]=await bucket.file(path(original)).download({decompress:false});
    check(data.length===record.size,409,"File unavailable.");
    await db.runTransaction(tx=>validate(tx,clock()));
    return data;
  }
  if(!upload)return;
  await bucket.file(path(fresh)).save(bytes,{resumable:false,preconditionOpts:{ifGenerationMatch:0},
    metadata:{contentType:"application/octet-stream",cacheControl:"private, no-store",contentDisposition:"attachment"}});
  await db.runTransaction(async tx=>{
    const now=clock();
    await validate(tx,now);
    if(original)tx.update(original,{status:"replaced",requested:false});
    tx.create(fresh,{clientId,name,size:bytes.length,sharedAt:now,expiresAt:now+day,requested:false,status:"shared"});
  });
}
