import assert from "node:assert/strict";
import fs from "node:fs";
import {initializeApp,deleteApp} from "firebase/app";
import {getFirestore,connectFirestoreEmulator,doc,getDoc,setDoc,serverTimestamp,setLogLevel,collection,query,where,getDocs} from "firebase/firestore";
const host=process.env.FIRESTORE_EMULATOR_HOST,projectId="demo-siteyeti";
assert.equal(host,"127.0.0.1:18974");
assert.equal(process.env.GCLOUD_PROJECT,projectId);
const content=fs.readFileSync("firestore.sandbox.rules","utf8");
const email=content.match(/'([^'\s]+@[^'\s]+)'/)[1];
const result=await fetch("http://"+host+"/emulator/v1/projects/"+projectId+"/databases/sandbox:securityRules",{
 method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({rules:{files:[{name:"firestore.rules",content}]}})});
assert.ok(result.ok,"rules emulator returned "+result.status);
const apps=[];
function login(sub,email,provider){
 const app=initializeApp({projectId,apiKey:"demo"},"session"+apps.length);
 apps.push(app);
 const db=getFirestore(app,"sandbox");
 connectFirestoreEmulator(db,"127.0.0.1",18974,{mockUserToken:{sub,email,email_verified:true,firebase:{sign_in_provider:provider}}});
 return db;
}
setLogLevel("silent");
const team=login("staff",email,"google.com");
const client=login("client","a".repeat(36)+"@sandbox.siteyeti.invalid","password");
const old=login("client","a".repeat(36)+"@clients.siteyeti.invalid","password");
const other=login("other","b".repeat(36)+"@sandbox.siteyeti.invalid","password");
const denied=async p=>assert.rejects(p,e=>e.code==="permission-denied");
const id="a".repeat(20),path="clients/"+id;
try{
 await denied(getDoc(doc(team,"access/closed")));
 await getDoc(doc(team,"access/team"));
 await denied(getDoc(doc(client,"access/team")));
 const fake={email:"",contact:"",name:"Test",username:"example",passwordUid:"client",active:true,by:"staff",revision:1,updated:serverTimestamp()};
 await denied(setDoc(doc(team,path),{...fake,email:"person@example.org"}));
 await setDoc(doc(team,path),fake);
 await getDoc(doc(client,path));
 const directory="clientContacts/"+id,details={phone:"555-0100",by:"staff",updated:serverTimestamp()};
 await setDoc(doc(team,directory),details);
 await getDocs(collection(team,"clientContacts"));
 await denied(getDoc(doc(client,directory)));
 await denied(getDocs(collection(client,"clientContacts")));
 await denied(setDoc(doc(client,directory),{...details,by:"client"}));
 await denied(setDoc(doc(team,directory),{...details,active:true}));
 await denied(setDoc(doc(team,directory),{...details,address:"x".repeat(321)}));
 await setDoc(doc(team,directory),{...details,preferred:"Email",contactEmail:"example@example.org"});
 console.log("PASS sandbox contact details private even from linked client");
 await denied(getDoc(doc(old,path)));
 await denied(getDoc(doc(other,path)));
 await denied(setDoc(doc(client,path),fake));
 await getDoc(doc(client,path+"/testAutopay/plan"));
 await denied(getDoc(doc(client,"stripeTestCustomers/"+id)));
 await denied(getDoc(doc(team,"stripeTestCustomers/"+id)));
 await getDocs(query(collection(client,"clients"),where("passwordUid","==","client"),where("active","==",true)));
 await getDocs(query(collection(client,"invoices"),where("clientId","==",id),where("state","in",["open","paid"])));
 console.log("PASS sandbox admin, client, legacy denial, private billing, ownership and scoped queries");
}finally{await Promise.all(apps.map(deleteApp))}
