#!/usr/bin/env node
'use strict';
// Synthetic, local-only rehearsal. No token, GitHub requests, git commit/push,
// issue comments, PR creation, or writes to the repository or website.
const fs=require('fs'),os=require('os'),path=require('path'),{execFileSync}=require('child_process');
const {verifyIssueSnapshot,authorized}=require('./publisher-input');
const {prepareAdvertisement}=require('./publisher-core');
const ROOT=path.resolve(__dirname,'../..');
const EXTRAS=['ext/tools/publisher-core.js','ext/tools/publisher-github.js','ext/tools/publisher-dry-run.js','ext/tools/test-publisher-github.js'];
function safeCopy(root){
 const files=execFileSync('git',['ls-files','-z'],{cwd:ROOT,encoding:'utf8'}).split('\0').filter(Boolean);
 for(const name of new Set([...files,...EXTRAS])){
  if(name.startsWith('/')||name.split('/').includes('..'))throw Error('مسار نسخة الاختبار غير صالح');
  const src=path.join(ROOT,name);if(!fs.existsSync(src))continue;
  const st=fs.lstatSync(src);if(!st.isFile())throw Error('ملف اختبار غير آمن');
  const dest=path.join(root,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(src,dest);
 }
 const modules=path.join(ROOT,'ext/node_modules');if(!fs.existsSync(modules))throw Error('ثبّت أدوات الاختبار محليًا قبل المحاكاة');
 fs.symlinkSync(modules,path.join(root,'ext/node_modules'),'dir');
}
function run(root,bin,args,timeout){
 const env={...process.env};for(const k of ['GITHUB_TOKEN','GH_TOKEN','PUBLISHER_COMMENT_MARKER','GITHUB_EVENT_PATH','GITHUB_STEP_SUMMARY','NODE_OPTIONS'])delete env[k];
 return execFileSync(bin,args,{cwd:root,env,encoding:'utf8',timeout,maxBuffer:20*1024*1024,stdio:['ignore','pipe','pipe']});
}
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hospital-ad-dry-run-')),root=path.join(tmp,'checkout');fs.mkdirSync(root);
 try{
  console.log('محاكاة محلية معزولة: لا GitHub، لا دفع، لا تعليق، لا نشر.');safeCopy(root);
  const image=fs.readFileSync(path.join(root,'ext/media/above-700-q68-v1.webp')).toString('base64');
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Aden',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const fields=[['صفحة النشر','offers.html (صفحة العروض فقط - الافتراضي)'],['طريقة اعتماد النشر','direct (نشر تلقائي مباشر بعد نجاح الفحوصات - الافتراضي)'],['عنوان المنشور','إعلان تجريبي محلي'],['تفاصيل المنشور','```text\nاختبار لا يُنشر\n```'],['صورة المنشور','data:image/webp;base64,'+image]];
  const body=fields.map(([k,v])=>`### ${k}\n\n${v}\n`).join('\n'),original={title:'[نشر إعلان] تجربة',state:'open',user:{id:123,login:'local'},author_association:'OWNER',body};
  const ad=verifyIssueSnapshot(original,{...original,body:body.replace(/\n/g,'\r\n')},today);
  if(!authorized(original.author_association,'write'))throw Error('فشل التحقق التجريبي من الصلاحية');
  console.log('✅ تحليل تذكرة تجريبية والتحقق من هويتها محليًا');
  const result=await prepareAdvertisement(root,ad,'issue-987654321',path.join(tmp,'input'));
  if(result.prepared.fallback||!result.imageInfo.width||!result.imageInfo.height)throw Error('لم تُحوّل الصورة التجريبية');
  const generated=JSON.parse(fs.readFileSync(path.join(root,'ext/periodic-ads.json'),'utf8'));
  if(!generated.items.some(x=>x.id==='issue-987654321'&&x.image===result.image))throw Error('لم يُبن الإعلان داخل النسخة المؤقتة');
  console.log('✅ تجهيز الصورة وبناء الإعلان في نسخة مؤقتة');
  const guard=run(root,process.execPath,['ext/tools/content-guard.js'],120000);if(!/TOTAL\/الإجمالي\s*\|\s*4900\s*\|\s*2089\b/.test(guard))throw Error('فشل حارس المحتوى');
  console.log('✅ الحارس 4900/2089');
  const tests=run(root,process.execPath,['ext/tools/test-all.js'],600000);if(!tests.includes('75/75 ناجحة'))throw Error('لم يكتمل اختبار البحث 75/75');
  console.log('✅ البحث 75/75 وبقية اختبارات الموقع والناشر والمتصفح');
  run(root,'npm',['run','--prefix','ext','test:agent-browser'],180000);console.log('✅ agent-browser');
  console.log('✅ اكتملت المحاكاة فقط؛ لم يُنشر إعلان.');
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error('❌ فشلت المحاكاة المحلية:',e.message.split('\n')[0]);process.exitCode=1});
