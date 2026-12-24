'use strict';
// End-to-end control-flow simulation uses a local bare git repository and a
// fake fetch layer. It never contacts GitHub or the public site.
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');
const ROOT=path.resolve(__dirname,'../..');
const EXTRAS=['ext/tools/publisher-core.js','ext/tools/publisher-github.js','ext/tools/test-publisher-mock.cjs','ext/tools/test-publisher-github.js'];
function cmd(cwd,bin,args,opts={}){return cp.execFileSync(bin,args,{cwd,stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:120000,...opts});}
function copy(root){const files=cmd(ROOT,'git',['ls-files','-z']).split('\0').filter(Boolean);for(const f of new Set([...files,...EXTRAS])){const src=path.join(ROOT,f);if(!fs.existsSync(src))continue;assert(fs.lstatSync(src).isFile());const dest=path.join(root,f);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(src,dest);}}
function refs(bare){return cmd(bare,'git',['for-each-ref','--format=%(refname)','refs/heads/']).trim().split('\n').filter(Boolean);}
for(const mode of ['retry','network-fail','invalid-image','protected','uncertain','post-fail']){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'publisher-flow-')),work=path.join(tmp,'work'),bare=path.join(tmp,'remote.git');fs.mkdirSync(work);
 try{
  copy(work);cmd(work,'git',['init','--initial-branch=main']);cmd(work,'git',['config','user.name','Test']);cmd(work,'git',['config','user.email','test@example.invalid']);cmd(work,'git',['add','-A']);cmd(work,'git',['commit','-qm','fixture']);cmd(work,'git',['init','--bare',bare]);cmd(work,'git',['remote','add','origin',bare]);cmd(work,'git',['push','-q','origin','main']);
  fs.symlinkSync(path.join(ROOT,'ext/node_modules'),path.join(work,'ext/node_modules'),'dir');
  if(mode==='protected'||mode==='uncertain'){const hook=path.join(bare,'hooks','pre-receive');fs.writeFileSync(hook,'#!/bin/sh\nwhile read old new ref; do\n if [ "$ref" = refs/heads/main ]; then echo "'+(mode==='protected'?'GH006 protected branch':'temporary failure')+'" >&2; exit 1; fi\ndone\nexit 0\n',{mode:0o755});}
  const raw=fs.readFileSync(path.join(work,'ext/media/above-700-q68-v1.webp')).toString('base64'),image=mode==='invalid-image'?'data:image/webp;base64,@@@':'data:image/webp;base64,'+raw;
  const selection=mode==='post-fail'?'pr (طلب مراجعة عبر Pull Request)':'direct (نشر تلقائي مباشر بعد نجاح الفحوصات - الافتراضي)';
  const labels=['صفحة النشر','طريقة اعتماد النشر','عنوان المنشور','تفاصيل المنشور','صورة المنشور'],values=['offers.html (صفحة العروض فقط - الافتراضي)',selection,'تجربة محلية','```text\nاختبار\n```',image],body=labels.map((x,i)=>`### ${x}\n\n${values[i]}\n`).join('\n');
  const issue={number:123,title:'[نشر إعلان] تجربة',body,state:'open',user:{id:123,login:'owner'},author_association:'OWNER'};
  const event=path.join(tmp,'event.json'),log=path.join(tmp,'mock.log');fs.writeFileSync(event,JSON.stringify({issue,action:'opened',sender:issue.user}));fs.writeFileSync(log,'');
  const env={...process.env,NODE_OPTIONS:'--require='+path.join(work,'ext/tools/test-publisher-mock.cjs'),GITHUB_EVENT_PATH:event,GITHUB_EVENT_NAME:'issues',GITHUB_REPOSITORY:'test/repo',GITHUB_TOKEN:'synthetic-token',TEST_MOCK_LOG:log,TEST_MOCK_MODE:mode};
  const run=()=>cp.spawnSync(process.execPath,['ext/tools/publish-periodic-ad.js'],{cwd:work,env,encoding:'utf8',timeout:120000,maxBuffer:3*1024*1024});
  let r=run();if(r.error)throw r.error;let logs=fs.readFileSync(log,'utf8');assert(!logs.includes('synthetic-token')&&!logs.includes(raw));
  if(mode==='retry'){assert.equal(r.status,0,r.stderr);assert((r.stdout+r.stderr).includes('ECONNRESET'));const data=JSON.parse(cmd(bare,'git',['show','main:ext/periodic-ads.json']));assert(data.items.some(x=>x.id==='issue-123'));}
  if(mode==='network-fail'){assert.notEqual(r.status,0);assert(logs.includes('issue_read')&&logs.includes('ECONNRESET'));assert(!refs(bare).some(x=>x.includes('periodic-ad')));}
  if(mode==='invalid-image'){assert.notEqual(r.status,0);assert(logs.includes('لن تُستبدل تلقائيًا'));assert(!refs(bare).some(x=>x.includes('periodic-ad')));}
  if(mode==='protected'){assert.equal(r.status,0,r.stderr);assert(refs(bare).includes('refs/heads/publish-periodic-ad-123'));assert.equal((logs.match(/PR_POST/g)||[]).length,1);}
  if(mode==='uncertain'){assert.notEqual(r.status,0);assert(logs.includes('نتيجة الدفع غير مؤكدة'));assert(!refs(bare).some(x=>x.includes('periodic-ad')));assert(!logs.includes('PR_POST'));}
  if(mode==='post-fail'){assert.notEqual(r.status,0);assert(refs(bare).includes('refs/heads/publish-periodic-ad-123'));assert.equal((logs.match(/PR_POST/g)||[]).length,1);fs.writeFileSync(path.join(work,'ext/periodic-ads.json'),cmd(bare,'git',['show','main:ext/periodic-ads.json']));r=run();assert.notEqual(r.status,0);logs=fs.readFileSync(log,'utf8');assert.equal((logs.match(/PR_POST/g)||[]).length,1);assert(logs.includes('فرع سابق'));}
  console.log('✅ تدفق محلي آمن:',mode);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
