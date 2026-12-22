import {initializeApp,deleteApp} from "firebase/app";
import {initializeAuth,inMemoryPersistence,connectAuthEmulator,createUserWithEmailAndPassword,signInWithEmailAndPassword,deleteUser} from "firebase/auth";
import {doc,getDocFromServer,runTransaction,serverTimestamp} from "firebase/firestore";

const handlePattern=/^[a-z0-9][a-z0-9._-]{2,39}$/;
const alias=key=>key+"@clients.siteyeti.invalid";
const lookup=(db,name)=>doc(db,"loginKeys",name);
const normalizeUsername=value=>value.trim().replace(/^@/,"").toLowerCase();

export function loginError(error,password){
  const code=error?.code;
  if(code==="username-format")return "Enter your client username, with or without @. To use an email, choose Continue with Google.";
  if(["auth/invalid-credential","auth/wrong-password","auth/user-not-found","auth/invalid-login-credentials"].includes(code)){
    if(password.trim()!==password)return "Could not sign in. Your password starts or ends with a space. Check the exact password and try again.";
    return "Could not sign in. Check the username and password. Passwords are case-sensitive. Ask siteYeti to reset your login if needed.";
  }
  if(code==="auth/too-many-requests"||code==="resource-exhausted")return "Too many attempts. Please wait before trying again.";
  if(["unavailable","deadline-exceeded","auth/network-request-failed"].includes(code))
    return "Could not reach the sign-in service. Check your connection and try again.";
  if(code==="auth/user-disabled")return "This login is disabled. Contact siteYeti for help.";
  if(code==="auth/web-storage-unsupported")return "Allow browser storage for this site and try signing in again.";
  // Keep raw Firebase messages, internal aliases and account details out of the UI.
  const reason=/^(auth\/)?[a-z-]+$/.test(code||"")?code:"unexpected-error";
  return "The sign-in service could not complete your request. Send siteYeti this code ("+reason+").";
}

export async function loginWithUsername(db,auth,username,password){
  const name=normalizeUsername(username);
  if(!handlePattern.test(name))throw {code:"username-format"};
  const key=(await getDocFromServer(lookup(db,name))).data()?.key;
  if(!key)throw {code:"auth/invalid-credential"};
  return signInWithEmailAndPassword(auth,alias(key),password);
}

// A fresh Firebase identity on every reset invalidates the previous UID at the
// profile boundary. No password is persisted in Firestore or in the admin session.
export async function changeCredentials(ctx,client,fields){
  const {db,uid}=ctx;
  const username=fields?normalizeUsername(fields.username):"";
  if(fields){
    if(!handlePattern.test(username))throw Error("Use 3–40 letters, digits, dots, underscores or hyphens. Start with a letter or digit.");
    if(ctx.data.clients.some(c=>c.id!==client.id&&c.username===username))throw Error("That username is already assigned.");
    if(fields.password.length<12||!fields.password.trim())throw Error("Use a password of at least 12 characters.");
    if(fields.password.trim()!==fields.password)throw Error("Remove the space at the beginning or end of the new password.");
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
      // Verify the replacement before revoking any previous login.
      const verified=await signInWithEmailAndPassword(auth,alias(key),fields.password);
      if(verified.user.uid!==created.uid)throw Error("Could not verify the new login. The profile has not changed.");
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
