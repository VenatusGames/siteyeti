import {spawnSync} from "node:child_process";
import {existsSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";

// DPAPI binds the encrypted key to the signed-in Windows user. Plain keys
// travel via anonymous pipes, never command-line arguments, Git, or log files.
function transform(op, input) {
  const shell=join(process.env.SystemRoot,"System32/WindowsPowerShell/v1.0/powershell.exe");
  const cmd=`$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())
$out=[Security.Cryptography.ProtectedData]::${op}($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::Write([Convert]::ToBase64String($out))`;
  const result=spawnSync(shell,["-NoProfile","-NonInteractive","-Command",cmd],{
    windowsHide:true,input:Buffer.from(input).toString("base64"),encoding:"utf8",timeout:15000
  });
  if(result.status!==0 || !result.stdout)throw Error("Windows user protection unavailable.");
  return Buffer.from(result.stdout,"base64");
}
export function windowsVault() {
  if(process.platform!=="win32"||!process.env.LOCALAPPDATA) throw Error("Run on the authorized Windows PC.");
  const folder=join(process.env.LOCALAPPDATA,"siteYeti","DemoKeys");
  function path(number,version) {
    if(!/^[0-9]{3,6}$/.test(number)||!/^[a-f0-9]{16}$/.test(version))throw Error("Invalid demo identity.");
    return join(folder,number+"-"+version+".dpapi");
  }
  return {
    read(number,version) {
      const file=path(number,version);
      if(!existsSync(file))return null;
      const key=transform("Unprotect",readFileSync(file));
      if(key.length!==32)throw Error("Unexpected key length.");
      return key;
    },
    write(number,version,key) {
      if(key.length!==32)throw Error("Unexpected key length.");
      const bytes=transform("Protect",key);
      if(!transform("Unprotect",bytes).equals(Buffer.from(key)))throw Error("Could not verify protected key.");
      mkdirSync(folder,{recursive:true});
      writeFileSync(path(number,version),bytes,{flag:"wx"});
    }
  };
}
