'use strict';
// Only read-only GitHub requests may be retried. Never log URLs, response bodies,
// request bodies, credentials, or arbitrary network error messages.
const TRANSIENT_CODES=new Set(['EAI_AGAIN','ECONNRESET','ECONNREFUSED','ETIMEDOUT','EHOSTUNREACH','ENETUNREACH','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT']);
const TRANSIENT_STATUS=new Set([408,429,500,502,503,504]);
const NETWORK_CODES=new Set([...TRANSIENT_CODES,'ENOTFOUND','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','SELF_SIGNED_CERT_IN_CHAIN']);
function networkKind(err){
 const name=err?.name;if(name==='TimeoutError'||name==='AbortError')return 'TIMEOUT';
 for(const candidate of [err?.code,err?.cause?.code,err?.cause?.cause?.code])if(NETWORK_CODES.has(candidate))return candidate;
 return 'NETWORK_UNKNOWN';
}
class GitHubRequestError extends Error {
 constructor(operation,kind,status,attempt,method){super(`GitHub: ${operation}؛ ${kind}${status?' HTTP '+status:''}؛ المحاولات ${attempt}${method!=='GET'&&(!status||status>=500)?'؛ نتيجة عملية الكتابة غير مؤكدة، راجع GitHub قبل الإعادة':''}`);this.name='GitHubRequestError';this.operation=operation;this.kind=kind;this.status=status||null;this.attempt=attempt;this.method=method;}
}
function createGitHubClient({repo,token,fetchImpl=global.fetch,wait=ms=>new Promise(r=>setTimeout(r,ms)),onRetry=()=>{}}){
 if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||!token)throw Error('Missing GitHub context');
 const base=`https://api.github.com/repos/${repo}`,headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'hospital-ad-publisher'};
 return async function request(route,{operation,method='GET',body,allow404=false}={}){
  if(!/^\/[a-zA-Z0-9_./?%=&:-]+$/.test(route)||!operation||!/^[a-z0-9_-]+$/.test(operation)||!['GET','POST'].includes(method))throw Error('Invalid GitHub request');
  const attempts=method==='GET'?3:1;
  for(let n=1;n<=attempts;n++){
   let r;try{r=await fetchImpl(base+route,{method,headers:{...headers,...(body?{'Content-Type':'application/json'}:{})},...(body?{body}:{}),redirect:'error',signal:AbortSignal.timeout(30000)});}catch(err){
    const kind=networkKind(err),retry=method==='GET'&&(TRANSIENT_CODES.has(kind)||kind==='TIMEOUT'||kind==='NETWORK_UNKNOWN')&&n<attempts;
    if(!retry)throw new GitHubRequestError(operation,kind,null,n,method);
    onRetry({operation,kind,attempt:n});await wait(250*2**(n-1));continue;
   }
   if(allow404&&r.status===404)return null;
   if(!r.ok){if(method==='GET'&&TRANSIENT_STATUS.has(r.status)&&n<attempts){onRetry({operation,kind:'HTTP_'+r.status,attempt:n});await wait(250*2**(n-1));continue;}throw new GitHubRequestError(operation,'HTTP_ERROR',r.status,n,method);}
   if(r.status===204)return null;
   try{return await r.json();}catch(_){throw new GitHubRequestError(operation,'INVALID_RESPONSE',r.status,n,method);}
  }
 };
}
module.exports={createGitHubClient,GitHubRequestError,networkKind};
