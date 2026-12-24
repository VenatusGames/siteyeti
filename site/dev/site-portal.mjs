// Portable connector for sites with their own sign-in form. No SDK or service
// account required. Always call verify on the trusted server before granting access.
export async function accountId(email){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(email.trim().toLowerCase()));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
}

const denied=()=>Object.assign(new Error("Check your email and password or contact your site administrator."),{status:401});
const offline=()=>Object.assign(new Error("Site Portal is unavailable. Try again later."),{status:503});
async function request(url,options={}){
  let response;
  try{
    response=await fetch(url,{...options,cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(10000)});
  }catch{throw offline();}
  if(response.status===429)throw Object.assign(new Error("Too many attempts. Try again later."),{status:429});
  if(response.status>=500)throw offline();
  if(!response.ok)throw denied();
  return response.json();
}

export function createSitePortal(connection){
  const [project,site,scope,apiKey,...extra]=String(connection).trim().split(":");
  if(project!=="siteyeti-327f1"||!/^[A-Za-z0-9]{20}$/.test(site||"")||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(scope||"")||
    !/^[a-zA-Z0-9_-]+$/.test(apiKey||"")||extra.length)throw Error("Invalid Site Portal connection code.");
  const root="https://firestore.googleapis.com/v1/projects/"+project+"/databases/(default)/documents/sites/"+site+"/portals/"+scope;
  const auth="https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+apiKey;
  async function verify(token){
    if(typeof token!=="string"||token.length>8192||!/^([a-f0-9]{64}):[a-zA-Z0-9._-]+$/.test(token))throw denied();
    const [id,idToken]=token.split(":");
    const options={headers:{Authorization:"Bearer "+idToken}};
    // An authenticated alias read is exclusive to this site's current employee.
    // Directory managers alone cannot use their dashboard token as that employee.
    const proof=await request(root+"/keys/"+id,options);
    const {fields}=await request(root+"/accounts/"+id,options);
    if(!fields?.uid?.stringValue||!fields.email?.stringValue||!fields.key?.stringValue||
       fields.key.stringValue!==proof.fields?.key?.stringValue||await accountId(fields.email.stringValue)!==id)throw denied();
    return {uid:fields.uid.stringValue,email:fields.email.stringValue};
  }
  async function signIn(email,password){
    if(typeof email!=="string"||email.length>254||typeof password!=="string"||!password||password.length>256)throw denied();
    const id=await accountId(email);
    const {fields}=await request(root+"/keys/"+id);
    const key=fields?.key?.stringValue;
    if(!/^[a-f0-9-]{36}$/.test(key||""))throw denied();
    const login=await request(auth,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({email:key+"@"+scope+".staff.siteyeti.invalid",password,returnSecureToken:true})});
    const token=id+":"+login.idToken;
    const employee=await verify(token);
    return {...employee,token,expiresAt:Date.now()+Number(login.expiresIn)*1000};
  }
  return {signIn,verify};
}
