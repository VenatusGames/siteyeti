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
