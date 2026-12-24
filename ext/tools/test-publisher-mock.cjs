'use strict';
// Loaded only by the isolated test-publisher-flow fixture; denies real network.
const fs=require('fs'),cp=require('child_process');const original=cp.execFileSync;
cp.execFileSync=function(bin,args,opts){if(bin===process.execPath&&args[0]==='ext/tools/content-guard.js')return 'TOTAL/الإجمالي | 4900 | 2089 | PASS';if(bin===process.execPath&&args[0]==='ext/tools/test-all.js')return 'النتيجة: 75/75 ناجحة';if(bin==='npm'&&args.includes('test:agent-browser'))return 'PASS';return original.call(this,bin,args,opts);};
const event=JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH));let reads=0;
const output=process.env.TEST_MOCK_LOG,mode=process.env.TEST_MOCK_MODE;
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json'}});
global.fetch=async(input,opts={})=>{
 const u=new URL(input),route=u.pathname;if(u.hostname==='api.github.com'){
  if(route.endsWith('/comments')){fs.appendFileSync(output,'COMMENT '+JSON.parse(opts.body).body+'\n');return json({id:1});}
  if(route.endsWith('/issues/123')){reads++;if((mode==='retry'&&reads===1)||mode==='network-fail'){const e=new TypeError('fetch failed');e.cause={code:'ECONNRESET'};throw e;}return json(event.issue);}
  if(route.endsWith('/permission'))return json({permission:'admin',user:{id:123}});
  if(route.includes('/git/ref/heads/')){const branch=route.split('/').pop();let exists=true;try{original('git',['ls-remote','--exit-code','--heads','origin','refs/heads/'+branch],{stdio:'pipe'})}catch(_){exists=false}return exists?json({ref:branch}):json({},404);}
  if(route.endsWith('/check-runs'))return json({check_runs:[{name:'Cloudflare Pages',status:'completed',conclusion:'success'}]});
  if(route.endsWith('/pulls')){fs.appendFileSync(output,'PR_POST\n');if(mode==='post-fail'){const e=new TypeError('fetch failed');e.cause={code:'ECONNRESET'};throw e;}return json({html_url:'https://github.com/test/repo/pull/1'});}
  throw Error('Mock blocked unexpected GitHub route');
 }
 if(u.hostname==='alanharhospital.com'){
  if(opts.method==='HEAD')return new Response(null,{status:200,headers:{'content-type':'image/webp'}});
  return new Response(fs.readFileSync(route.slice(1)),{status:200});
 }
 throw Error('Mock blocked all other network');
};
