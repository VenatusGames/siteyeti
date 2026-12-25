export const checkInterval=5*60*1000;
// Probe every five minutes. A stable result only needs a shared heartbeat
// once per hour. Explicit checks keep their original five-minute cadence.
export function shouldPublish(site,result,automatic,now=Date.now()){
  const age=now-(site.updated?.toMillis()||0);
  return site.result!==result||age<0||age>=(automatic?12:1)*checkInterval;
}

// A no-cors response proves the server responded, but does not expose its HTTP code.
export async function probeSite(url,request=fetch){
  const signal=AbortSignal.timeout(9000);
  for(const mode of ["cors","no-cors"]){
    try{
      const options={mode,credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",signal};
      let response=await request(url,{...options,method:"HEAD"});
      if(response.status===405||response.status===501){
        response=await request(url,{...options,method:"GET"});
        response.body?.cancel().catch(()=>{});
      }
      return response.type==="opaque"?"Response · status hidden":"HTTP "+response.status;
    }catch(error){
      if(signal.aborted||error.name==="TimeoutError")return "Timed out";
    }
  }
  return "Unreachable";
}

export function siteStatus(result){
  if(!result||result==="Unchecked"||result==="Checking…")return ["Checking…","open"];
  if(result==="Response · status hidden")return ["Reachable","open"];
  if(result.startsWith("HTTP 2"))return ["Online · "+result.slice(5),"ok"];
  if(result==="Unconfirmed · check connection")return ["Unconfirmed","bad"];
  return [result,"bad"];
}
