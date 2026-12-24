'use strict';
const assert=require('assert');
const {createGitHubClient,GitHubRequestError,networkKind}=require('./publisher-github');
(async()=>{
 let calls=0,retries=[];
 const client=createGitHubClient({repo:'test/repo',token:'secret-not-for-logs',wait:async()=>{},onRetry:x=>retries.push(x),fetchImpl:async(_u,opts)=>{
  calls++;assert.equal(opts.redirect,'error');if(calls===1){const e=new TypeError('fetch failed https://example.invalid/?secret=secret-not-for-logs');e.cause={code:'ECONNRESET'};throw e}if(calls===2)return new Response('',{status:503});return Response.json({ok:true});}});
 assert.deepStrictEqual(await client('/issues/1',{operation:'issue_read'}),{ok:true});assert.equal(calls,3);assert.deepStrictEqual(retries.map(x=>x.kind),['ECONNRESET','HTTP_503']);assert(!JSON.stringify(retries).includes('secret'));
 let count=0;const denied=createGitHubClient({repo:'test/repo',token:'x',wait:async()=>{},fetchImpl:async()=>{count++;return new Response('',{status:403})}});
 await assert.rejects(denied('/issues/1',{operation:'issue_read'}),e=>e instanceof GitHubRequestError&&e.status===403&&e.attempt===1);assert.equal(count,1);
 count=0;const mutation=createGitHubClient({repo:'test/repo',token:'x',wait:async()=>{},fetchImpl:async()=>{count++;const e=new TypeError('secret-not-for-logs');e.cause={code:'ETIMEDOUT'};throw e}});
 await assert.rejects(mutation('/pulls',{operation:'create_pull_request',method:'POST',body:'{"secret":"private"}'}),e=>e instanceof GitHubRequestError&&e.kind==='ETIMEDOUT'&&e.message.includes('غير مؤكدة')&&!e.message.includes('secret'));assert.equal(count,1);
 count=0;const post503=createGitHubClient({repo:'test/repo',token:'x',wait:async()=>{},fetchImpl:async()=>{count++;return new Response('',{status:503})}});await assert.rejects(post503('/pulls',{operation:'create_pull_request',method:'POST',body:'{}'}),e=>e.status===503&&e.attempt===1&&e.message.includes('غير مؤكدة'));assert.equal(count,1);
 count=0;const notFoundDns=createGitHubClient({repo:'test/repo',token:'x',wait:async()=>{},fetchImpl:async()=>{count++;const e=new Error('private');e.cause={code:'ENOTFOUND'};throw e}});await assert.rejects(notFoundDns('/issues/1',{operation:'issue_read'}),e=>e.kind==='ENOTFOUND'&&e.attempt===1);assert.equal(count,1);
 count=0;const unknown=createGitHubClient({repo:'test/repo',token:'x',wait:async()=>{},fetchImpl:async()=>{count++;throw new TypeError('sensitive https://bad.example/x')}});
 await assert.rejects(unknown('/issues/1',{operation:'issue_read'}),e=>e.kind==='NETWORK_UNKNOWN'&&e.attempt===3&&!e.message.includes('sensitive'));assert.equal(count,3);
 const missing=createGitHubClient({repo:'test/repo',token:'x',fetchImpl:async()=>new Response('',{status:404})});assert.equal(await missing('/git/ref/heads/example',{operation:'branch_read',allow404:true}),null);
 assert.equal(networkKind({cause:{code:'EAI_AGAIN',message:'private'}}),'EAI_AGAIN');assert.equal(networkKind({cause:{code:'UNTRUSTED-USER-DATA'}}),'NETWORK_UNKNOWN');
 console.log('✅ GitHub: تشخيص آمن ومحاولات قراءة محدودة ورفض إعادة الكتابة غير المؤكدة.');
})().catch(e=>{console.error(e);process.exitCode=1});
