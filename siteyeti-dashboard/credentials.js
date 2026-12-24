import {initializeApp,deleteApp} from "firebase/app";
import {initializeAuth,inMemoryPersistence,connectAuthEmulator,createUserWithEmailAndPassword,signInWithEmailAndPassword,deleteUser,
  EmailAuthProvider,reauthenticateWithCredential,updatePassword} from "firebase/auth";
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

export function validateNewPassword({password,confirmPassword,currentPassword}){
  if(!password||password.length<12||password.length>128||!password.trim())throw Error("Use a password of 12 to 128 characters.");
  if(password.trim()!==password)throw Error("Remove the space at the beginning or end of the new password.");
  if(password!==confirmPassword)throw Error("The passwords do not match.");
  if(password===currentPassword)throw Error("Choose a new password different from your current password.");
}

// Keep the client's UID (including account and billing links). The password
// goes only to Firebase Auth. Never copy it to a profile or an audit record.
export async function changeOwnPassword({db,auth,account,client},fields){
  validateNewPassword(fields);
  const linked=c=>account&&auth?.currentUser===account&&account.email&&c?.active&&c.username&&
    c.passwordUid===account.uid&&c.username===client.username;
  if(!linked(client)||!fields.currentPassword)throw Error("Sign in again with your client username and password.");
  try{
    if((await account.getIdTokenResult()).signInProvider!=="password")throw {code:"auth/user-mismatch"};
    const proof=EmailAuthProvider.credential(account.email,fields.currentPassword);
    await reauthenticateWithCredential(account,proof);
    const latest=await getDocFromServer(doc(db,"clients",client.id));
    if(!linked(latest.data()))throw {code:"auth/user-mismatch"};
    await updatePassword(account,fields.password);
  }catch(error){
    if(["auth/invalid-credential","auth/wrong-password","auth/invalid-login-credentials"].includes(error.code))
      throw Error("Your current password is incorrect. Try again or ask siteYeti to reset your login.");
    if(["auth/weak-password","auth/password-does-not-meet-requirements"].includes(error.code))
      throw Error("Choose a stronger password with a mix of letters, numbers and symbols.");
    if(error.code==="auth/too-many-requests")throw Error("Too many attempts. Wait before trying again.");
    if(["auth/network-request-failed","unavailable","deadline-exceeded"].includes(error.code))
      throw Error("Could not confirm the change. Check your connection and try signing in again.");
    throw Error("Could not change your password. Sign in again with your username or contact siteYeti.");
  }
}

// A fresh Firebase identity on every reset invalidates the previous UID at the
// profile boundary. No password is persisted in Firestore or in the admin session.
export async function changeCredentials(ctx,client,fields){
  const {db,uid}=ctx;
  const username=fields?normalizeUsername(fields.username):"";
  if(fields){
    if(!handlePattern.test(username))throw Error("Use 3–40 letters, digits, dots, underscores or hyphens. Start with a letter or digit.");
    if(ctx.data.clients.some(c=>c.id!==client.id&&c.username===username))throw Error("That username is already assigned.");
    validateNewPassword(fields);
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
