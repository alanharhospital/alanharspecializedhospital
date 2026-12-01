#!/usr/bin/env node
'use strict';
// GitHub Actions publisher. The issue is untrusted input; no field is passed to a shell.
const fs = require('fs');
const os = require('os');
const path = require('path');
const {execFileSync,spawnSync} = require('child_process');
const {parse, imageUrl, authorized, AUTO} = require('./publisher-input');
const ROOT=path.resolve(__dirname,'../..');
const repo=process.env.GITHUB_REPOSITORY || '';
const token=process.env.GITHUB_TOKEN || '';
const event=process.env.GITHUB_EVENT_PATH ? JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')) : {};
const issue=event.issue || {};
const apiBase=`https://api.github.com/repos/${repo}`;
if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token || !Number.isSafeInteger(issue.number)) throw Error('Missing GitHub context');
const headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'hospital-ad-publisher'};
async function api(route, options={}) {
  const r=await fetch(apiBase+route,{...options,headers:{...headers,...(options.body?{'Content-Type':'application/json'}:{}),...options.headers},signal:AbortSignal.timeout(30000)});
  if (!r.ok) throw Error(`GitHub API ${route.split('?')[0]}: HTTP ${r.status}`);
  return r.status===204 ? null : r.json();
}
async function comment(text) {
  await api(`/issues/${issue.number}/comments`,{method:'POST',body:JSON.stringify({body:text})});
  if (process.env.PUBLISHER_COMMENT_MARKER) fs.writeFileSync(process.env.PUBLISHER_COMMENT_MARKER,'posted');
}
function run(bin,args,options={}) {return execFileSync(bin,args,{cwd:ROOT,encoding:'utf8',timeout:120000,stdio:['ignore','pipe','pipe'],...options});}
async function verifyIssue() {
  const current=await api(`/issues/${issue.number}`);
  if (current.state!=='open' || current.user.login!==issue.user.login || current.body!==issue.body || current.title!==issue.title) throw Error('تغيرت التذكرة أثناء الفحص؛ أرسل طلبًا جديدًا');
  if (!['OWNER','MEMBER','COLLABORATOR'].includes(current.author_association)) throw Error('مقدم الطلب غير مخوّل');
  const perms=await api(`/collaborators/${encodeURIComponent(current.user.login)}/permission`);
  if (!authorized(current.author_association,perms.permission)) throw Error('مقدم الطلب لا يمتلك صلاحية كتابة');
}
async function download(start,dest) {
  let url=start;
  for(let i=0;i<6;i++) {
    if (!imageUrl(url)) throw Error('رابط الصورة أو التحويل غير مسموح');
    const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(30000),headers:{'User-Agent':'hospital-ad-publisher'}});
    if ([301,302,303,307,308].includes(r.status)) {const loc=r.headers.get('location');if(!loc)throw Error('تحويل صورة بلا عنوان');url=new URL(loc,url).href;continue;}
    if (!r.ok || !r.body) throw Error('تعذر تحميل مرفق الصورة');
    if (Number(r.headers.get('content-length')||0)>10*1024*1024) throw Error('الصورة أكبر من 10 ميغابايت');
    const chunks=[]; let total=0;
    for await (const chunk of r.body) {total+=chunk.length;if(total>10*1024*1024)throw Error('الصورة أكبر من 10 ميغابايت');chunks.push(chunk);}
    const b=Buffer.concat(chunks);
    const jpg=b.length>3 && b[0]===0xff && b[1]===0xd8 && b[2]===0xff;
    const png=b.length>8 && b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
    const webp=b.length>12 && b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WEBP';
    if(!jpg && !png && !webp) throw Error('نوع الصورة الفعلي غير مدعوم');
    fs.writeFileSync(dest,b,{flag:'wx'});return;
  }
  throw Error('تحويلات الصورة كثيرة');
}
function imageConvert(src,dst) {
  const limits=['-limit','memory','256MiB','-limit','map','512MiB','-limit','disk','1GiB'];
  const meta=run('identify',[...limits,'-ping','-format','%m %w %h %n',src]).trim();
  const m=/^(JPEG|PNG|WEBP) (\d+) (\d+) 1$/.exec(meta);
  if(!m || Number(m[2])*Number(m[3])>25000000 || Number(m[2])<1 || Number(m[3])<1) throw Error('الصورة متعددة الإطارات أو أبعادها غير آمنة');
  run('convert',[...limits,src,'-auto-orient','-resize','1600x1600>','-strip','-quality','88',dst]);
}
function git(args,allowFailure=false) {
  const auth=Buffer.from(`x-access-token:${token}`).toString('base64');
  const env={...process.env,GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'http.https://github.com/.extraheader',GIT_CONFIG_VALUE_0:`AUTHORIZATION: basic ${auth}`,GIT_TERMINAL_PROMPT:'0'};
  const result=spawnSync('git',args,{cwd:ROOT,env,encoding:'utf8',timeout:120000});
  if(result.error || result.status!==0) {if(allowFailure)return false;throw Error('تعذرت عملية Git: '+args[0]);}
  return (result.stdout || '').trim() || true;
}
async function createPr(branch,ad) {
  const body=`طلب نشر آلي من التذكرة #${issue.number}.\n\nنمط النشر: ${ad.mode}\n\nراجع الفحوص والصفحة والصورة قبل الدمج.`;
  return api('/pulls',{method:'POST',body:JSON.stringify({title:`نشر إعلان #${issue.number}`,head:branch,base:'main',body})});
}
async function verifyDeployment(sha, id, image, pages) {
  const deadline=Date.now()+6*60*1000;
  while(Date.now()<deadline) {
    try {
      const checks=await api(`/commits/${sha}/check-runs?per_page=100`);
      const cf=checks.check_runs.find(c=>c.name==='Cloudflare Pages' && c.status==='completed' && c.conclusion==='success');
      if (cf) {
        const suffix=`?publisher-check=${encodeURIComponent(sha)}`;
        const [r,img,map,bundle]=await Promise.all([fetch('https://alanharhospital.com/ext/periodic-ads.json'+suffix,{signal:AbortSignal.timeout(15000)}),fetch('https://alanharhospital.com'+image+suffix,{method:'HEAD',signal:AbortSignal.timeout(15000)}),fetch('https://alanharhospital.com/image-sitemap.xml'+suffix,{signal:AbortSignal.timeout(15000)}),fetch('https://alanharhospital.com/ext/periodic-ads-data.js'+suffix,{signal:AbortSignal.timeout(15000)})]);
        if(r.ok && img.ok && (img.headers.get('content-type')||'').startsWith('image/webp') && map.ok && bundle.ok) {
          const json=await r.json(), xml=await map.text(), js=await bundle.text();
          if(json.items.some(x=>x.id===id && x.image===image && pages.every(p=>(x.targetPages||['offers.html']).includes(p))) && xml.includes('https://alanharhospital.com'+image) && js.includes(id)) return true;
        }
      }
    } catch (_) { /* retry: a pending deployment or cache is not proof of publication */ }
    await new Promise(resolve=>setTimeout(resolve,15000));
  }
  return false;
}
async function main() {
  if (!issue.title || !issue.title.startsWith('[نشر إعلان]')) return;
  let tmp;
  try {
    await verifyIssue();
    const yemen=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Aden',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const ad=parse(issue.body,yemen), id=`issue-${issue.number}`;
    const dataPath=path.join(ROOT,'ext/periodic-ads.json');
    const data=JSON.parse(fs.readFileSync(dataPath,'utf8'));
    if(data.items.some(x=>x.id===id)) {await comment('هذا الطلب موجود بالفعل في سجل الإعلانات؛ لم تُنشأ نسخة مكررة. تحقق من حالة النشر وروابطه.');return;}
    tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hospital-publisher-'));
    const input=path.join(tmp,'image'); await download(ad.imageUrl,input);
    const image=`/ext/media/periodic-ad-${issue.number}.webp`;
    const output=path.join(ROOT,image.slice(1));
    if(fs.existsSync(output)) throw Error('اسم الصورة موجود مسبقًا؛ لم نستبدله');
    imageConvert(input,output);
    const createdAt=new Date().toISOString();
    data.items.push({id,date:createdAt.slice(0,10),createdAt,occasionDate:ad.occasionDate,image,title:ad.title,description:ad.description,targetPages:ad.targetPages});
    fs.writeFileSync(dataPath,JSON.stringify(data,null,2)+'\n');
    run('npm',['run','--prefix','ext','build:periodic-ads']);
    // All tests execute as trusted repository code; output is kept out of public logs.
    const guard=run(process.execPath,['ext/tools/content-guard.js']);
    if (!/TOTAL\/الإجمالي\s*\|\s*4900\s*\|\s*2089\b/.test(guard)) throw Error('أرقام حارس المحتوى لا تطابق 4900 و2089');
    const tests=run(process.execPath,['ext/tools/test-all.js'],{timeout:600000,maxBuffer:20*1024*1024});
    if (!tests.includes('75/75 ناجحة')) throw Error('لم تؤكد اختبارات البحث 75/75');
    run('npm',['run','--prefix','ext','test:agent-browser'],{timeout:180000,maxBuffer:5*1024*1024});
    run(process.execPath,['ext/tools/test-publisher-input.js']);
    await verifyIssue();
    git(['config','user.name','github-actions[bot]']);git(['config','user.email','41898282+github-actions[bot]@users.noreply.github.com']);
    const paths=['ext/periodic-ads.json','ext/periodic-ads-data.js','ext/periodic-ads-index.json','image-sitemap.xml','sitemap.xml','offers.html',image.slice(1)];
    if(fs.existsSync(path.join(ROOT,'periodic-ads/archive'))) paths.push('periodic-ads/archive');
    git(['add','--',...paths]);git(['commit','-m',`Publish periodic advertisement issue ${issue.number}`]);
    const sha=git(['rev-parse','HEAD']);
    if(ad.mode===AUTO && git(['push','origin','HEAD:refs/heads/main'],true)) {
      await comment(`✅ نجحت الفحوص ودُمج الإعلان في main (${sha.slice(0,7)}). جارٍ التحقق من النشر على Cloudflare.`);
      const live=await verifyDeployment(sha,id,image,ad.targetPages);
      const links=`[العروض](https://alanharhospital.com/offers#periodic-ads)${ad.targetPages.includes('index.html')?' · [الرئيسية](https://alanharhospital.com/#periodic-ads)':''} · [الصورة](https://alanharhospital.com${image}) · [خريطة الصور](https://alanharhospital.com/image-sitemap.xml)`;
      await comment(live?`✅ تم التحقق من نشر بيانات الإعلان والصورة على النطاق العام.\n\n${links}`:`⏳ تم الدمج، لكن تعذر تأكيد اكتمال نشر Cloudflare خلال المهلة؛ تحقق من حالة النشر قبل اعتباره منشورًا.\n\n${links}`);
      return;
    }
    const branch=`publish-periodic-ad-${issue.number}`;
    git(['push','origin',`HEAD:refs/heads/${branch}`]);
    const pr=await createPr(branch,ad);
    await comment(`✅ نجحت الفحوص. ${ad.mode===AUTO?'تعذر الدفع المباشر؛ استُخدم طلب سحب احتياطي.':'طلب السحب جاهز للمراجعة.'}\n\n[افتح طلب السحب وراجعه](${pr.html_url})\n\nلن يُعد الإعلان منشورًا حتى الدمج والتحقق من Cloudflare.`);
  } catch(e) {
    try {await comment(`❌ لم يكتمل طلب النشر: ${String(e.message).replace(/[\r\n]/g,' ').slice(0,300)}. لم يُؤكَّد النشر؛ راجع حالة main وطلبات السحب قبل إعادة المحاولة.`);} catch (_) {console.error('تعذر إرسال تعليق الحالة.');}
    console.error('Publisher failed:',String(e.message).replace(/[\r\n]/g,' ').slice(0,300));process.exitCode=1;
  } finally {if(tmp) fs.rmSync(tmp,{recursive:true,force:true});}
}
main();
