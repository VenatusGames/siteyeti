import {initializeApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {getStorage} from "firebase-admin/storage";
import {getFirestore} from "firebase-admin/firestore";
import {onRequest} from "firebase-functions/v2/https";
import {readFileSync} from "node:fs";
import {transfer,TransferError} from "./file-service.js";

const project="siteyeti-327f1";
const app=initializeApp({projectId:project});
const admins=JSON.parse(readFileSync(new URL("./team.json",import.meta.url),"utf8"));
const deps={admins,db:getFirestore(app),bucket:getStorage(app).bucket(project+"-client-transfers")};
export const siteYetiFiles=onRequest({
  region:"us-central1",serviceAccount:"siteyeti-files@"+project+".iam.gserviceaccount.com",
  memory:"512MiB",concurrency:2,maxInstances:2,timeoutSeconds:90,invoker:"public",cors:["https://siteyeti.dev"]
},async(req,res)=>{
  res.set("Cache-Control","private, no-store");
  res.set("X-Content-Type-Options","nosniff");
  if(req.method!=="POST"||req.get("origin")!=="https://siteyeti.dev"||process.env.GCLOUD_PROJECT!==project)
    return res.status(403).end();
  const token=/^Bearer (\S+)$/.exec(req.get("authorization")||"");
  const user=token&&await getAuth(app).verifyIdToken(token[1]).catch(()=>null);
  if(!user)return res.status(401).end();
  try{
    const action=req.get("x-transfer");
    const data=await transfer(deps,user,{action,clientId:req.get("x-client"),id:req.get("x-file"),
      name:decodeURIComponent(req.get("x-filename")||""),bytes:req.rawBody});
    if(!data)return res.status(204).end();
    res.set("Content-Disposition","attachment");
    return res.type("application/octet-stream").send(data);
  }catch(err){
    if(err instanceof TransferError)return res.status(err.status).json({message:err.message});
    return res.status(503).json({message:"Unable to complete the transfer. Refresh Files and try again."});
  }
});
