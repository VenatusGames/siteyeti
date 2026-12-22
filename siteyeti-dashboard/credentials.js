import {initializeApp,deleteApp} from "firebase/app";
import {initializeAuth,inMemoryPersistence,connectAuthEmulator,createUserWithEmailAndPassword,signInWithEmailAndPassword,deleteUser} from "firebase/auth";
import {doc,getDocFromServer,runTransaction,serverTimestamp} from "firebase/firestore";

const handlePattern=/^[a-z0-9][a-z0-9._-]{2,39}$/;
const alias=key=>key+"@clients.siteyeti.invalid";
const lookup=(db,name)=>doc(db,"loginKeys",name);

export async function loginWithUsername(db,auth,username,password){
  const name=username.trim().toLowerCase();
  if(!handlePattern.test(name))throw Error("Invalid username");
  const key=(await getDocFromServer(lookup(db,name))).data()?.key;
  if(!key)throw Error("Unknown login");
  return signInWithEmailAndPassword(auth,alias(key),password);
}

// A fresh Firebase identity on every reset invalidates the previous UID at the
// profile boundary. No password is persisted in Firestore or in the admin session.
export async function changeCredentials(ctx,client,fields){
  const {db,uid}=ctx;
  const username=fields?.username.trim().toLowerCase()||"";
  if(fields){
    if(!handlePattern.test(username))throw Error("Use 3–40 letters, digits, dots, underscores or hyphens. Start with a letter or digit.");
    if(ctx.data.clients.some(c=>c.id!==client.id&&c.username===username))throw Error("That username is already assigned.");
    if(fields.password.length<12||!fields.password.trim())throw Error("Use a password of at least 12 characters.");
    if(fields.password!==fields.confirmPassword)throw Error("The passwords do not match.");
  }
  const active=fields?!!fields.active:!!client.email&&client.active;
  const key=crypto.randomUUID();
  let isolated,created,committed=false;
  try{
    if(fields){
      isolated=initializeApp(db.app.options,"client-setup-"+key);
      const auth=initializeAuth(isolated,{persistence:inMemoryPersistence});
      if(EMULATOR_TEST)connectAuthEmulator(auth,"http://127.0.0.1:9099",{disableWarnings:true});
      created=(await createUserWithEmailAndPassword(auth,alias(key),fields.password)).user;
    }
    const ref=doc(db,"clients",client.id);
    await runTransaction(db,async tx=>{
      const current=(await tx.get(ref)).data();
      if(!current||current.revision!==client.revision)throw Error("Profile changed. Reopen it before changing the login.");
      if(username&&username!==current.username&&(await tx.get(lookup(db,username))).exists())
        throw Error("That username is already assigned.");
      if(current.username&&current.username!==username)tx.delete(lookup(db,current.username));
      if(username)tx.set(lookup(db,username),{key});
      tx.update(ref,{username,passwordUid:created?.uid||"",active,by:uid,updated:serverTimestamp(),revision:current.revision+1});
    });
    committed=true;
    ctx.toast(fields?"Client login saved":"Username access removed");
  }catch(error){
    if(error.code==="auth/operation-not-allowed")throw Error("Enable Email/Password in Firebase Authentication before assigning a login.");
    if(error.code?.startsWith("auth/"))throw Error("Could not create the login. Check your password and connection. ("+error.code+")");
    throw error;
  }finally{
    if(created&&!committed)await deleteUser(created).catch(()=>{});
    if(isolated)await deleteApp(isolated);
  }
}
