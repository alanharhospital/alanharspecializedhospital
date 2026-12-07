#!/usr/bin/env node
'use strict';
// GitHub Actions publisher. The issue is untrusted input; no field is passed to a shell.
const fs = require('fs');
const os = require('os');
const path = require('path');
const {execFileSync,spawnSync} = require('child_process');
const {parseDispatch, authorized, authorizedReopener, verifyIssueSnapshot, AUTO} = require('./publisher-input');
const {prepareAdvertisement,SafePublisherError} = require('./publisher-core');
const {createGitHubClient,GitHubRequestError} = require('./publisher-github');
const ROOT=path.resolve(__dirname,'../..');
const repo=process.env.GITHUB_REPOSITORY || '';
const token=process.env.GITHUB_TOKEN || '';
const event=process.env.GITHUB_EVENT_PATH ? JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')) : {};
const issue=event.issue || {}, dispatch=process.env.GITHUB_EVENT_NAME==='workflow_dispatch';
const actor=process.env.GITHUB_ACTOR || event.sender?.login || '';
const runId=process.env.GITHUB_RUN_ID || '';
if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token || (dispatch ? !/^\d+$/.test(runId) || !/^[A-Za-z0-9-]+$/.test(actor) : !Number.isSafeInteger(issue.number))) throw Error('Missing GitHub context');
const request=createGitHubClient({repo,token,onRetry:({operation,kind,attempt})=>console.log(`إعادة محاولة اتصال للقراءة: ${operation} ${kind} رقم ${attempt}`)});
let phase='التحقق من الطلب';
const SAFE_MESSAGES=new Set([
  'التذكرة مغلقة؛ أعد فتحها لتشغيل النشر واتركها مفتوحة حتى انتهاء الفحص',
  'هوية صاحب التذكرة غير متطابقة','صفة صاحب التذكرة غير مطابقة أو غير مخوّلة',
  'تغير عنوان التذكرة أثناء الفحص؛ أعد فتحها بعد مراجعتها','تغير محتوى طلب النشر أثناء الفحص؛ أعد فتح التذكرة بعد مراجعتها',
  'مقدم الطلب لا يمتلك صلاحية كتابة','من أعاد فتح التذكرة لا يمتلك صلاحية كتابة',
  'صفحة النشر غير مسموحة','طريقة النشر غير صالحة','عنوان المنشور غير صالح',
  'أرفق صورة واحدة فقط في تفاصيل المنشور أو حقل الصورة','حقول النموذج ناقصة','حقول النموذج غير معروفة أو مكررة'
]);
function stage(value){phase=value;console.log('مرحلة الناشر: '+value);}
async function api(route,options={}){return request(route,options);}
async function comment(text) {
  if (dispatch) {
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,text+'\n\n');
    else console.log(text);
  } else {
    await api(`/issues/${issue.number}/comments`,{method:'POST',operation:'issue_comment',body:JSON.stringify({body:text})});
    if (process.env.PUBLISHER_COMMENT_MARKER) fs.writeFileSync(process.env.PUBLISHER_COMMENT_MARKER,'posted');
  }
}
function run(bin,args,options={}) {return execFileSync(bin,args,{cwd:ROOT,encoding:'utf8',timeout:120000,stdio:['ignore','pipe','pipe'],...options});}
async function verifyIssue(todayYemen) {
  if (dispatch) {
    const perms=await api(`/collaborators/${encodeURIComponent(actor)}/permission`,{operation:'dispatch_permission'});
    if (!['admin','maintain','write'].includes(perms.permission)) throw Error('مقدم الطلب لا يمتلك صلاحية كتابة');
    return;
  }
  const current=await api(`/issues/${issue.number}`,{operation:'issue_read'});
  const ad=verifyIssueSnapshot(issue,current,todayYemen);
  const perms=await api(`/collaborators/${encodeURIComponent(current.user.login)}/permission`,{operation:'author_permission'});
  if (!authorized(current.author_association,perms.permission)) throw Error('مقدم الطلب لا يمتلك صلاحية كتابة');
  if(event.action==='reopened') {
    const sender=event.sender;
    if(!sender||!Number.isSafeInteger(sender.id)||sender.id<=0||!/^[-A-Za-z0-9]+$/.test(sender.login||''))throw Error('تعذّر التحقق ممن أعاد فتح التذكرة');
    const reopener=await api(`/collaborators/${encodeURIComponent(sender.login)}/permission`,{operation:'reopen_permission'});
    if(!authorizedReopener(sender,reopener))throw Error('من أعاد فتح التذكرة لا يمتلك صلاحية كتابة');
  }
  return ad;
}
function git(args,allowFailure=false) {
  const auth=Buffer.from(`x-access-token:${token}`).toString('base64');
  const env={...process.env,GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'http.https://github.com/.extraheader',GIT_CONFIG_VALUE_0:`AUTHORIZATION: basic ${auth}`,GIT_TERMINAL_PROMPT:'0'};
  const result=spawnSync('git',args,{cwd:ROOT,env,encoding:'utf8',timeout:120000});
  if(result.error || result.status!==0) {if(allowFailure){const text=(result.stderr||'')+' '+(result.stdout||'');return /GH006|GH013|protected branch|repository rule violations/i.test(text)?'protected':'uncertain';}throw Error('تعذرت عملية Git: '+args[0]);}
  return (result.stdout || '').trim() || true;
}
async function createPr(branch,ad) {
  const source=dispatch?`تشغيل Actions رقم ${runId}`:`التذكرة #${issue.number}`;
  const body=`طلب نشر آلي من ${source}.\n\nنمط النشر: ${ad.mode}\n\nراجع الفحوص والصفحة والصورة قبل الدمج.`;
  return api('/pulls',{method:'POST',operation:'create_pull_request',body:JSON.stringify({title:`نشر إعلان ${source}`,head:branch,base:'main',body})});
}
async function verifyDeployment(sha, id, image, pages) {
  const deadline=Date.now()+6*60*1000;
  while(Date.now()<deadline) {
    try {
      const checks=await api(`/commits/${sha}/check-runs?per_page=100`,{operation:'cloudflare_checks'});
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
  if (!dispatch && (!issue.title || !issue.title.startsWith('[نشر إعلان]'))) return;
  let tmp;
  try {
    const yemen=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Aden',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    stage('التحقق من التذكرة والصلاحيات');
    const verified=await verifyIssue(yemen);
    const ad=dispatch?parseDispatch(event.inputs,yemen):verified;
    const key=dispatch?`run-${runId}`:String(issue.number),id=dispatch?`run-${runId}`:`issue-${issue.number}`;
    const dataPath=path.join(ROOT,'ext/periodic-ads.json');
    const data=JSON.parse(fs.readFileSync(dataPath,'utf8'));
    if(data.items.some(x=>x.id===id)) {await comment('هذا الطلب موجود بالفعل في سجل الإعلانات؛ لم تُنشأ نسخة مكررة. تحقق من حالة النشر وروابطه.');return;}
    const branch=`publish-periodic-ad-${key}`;
    const existing=await api(`/git/ref/heads/${branch}`,{operation:'existing_publication_branch',allow404:true});
    if(existing)throw new SafePublisherError('يوجد فرع سابق لهذا الطلب؛ راجع طلبات السحب وحالة النشر قبل الإعادة لتجنب التكرار');
    tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hospital-publisher-'));
    stage('تحويل الصورة وبناء الإعلان');
    const {image,prepared}=await prepareAdvertisement(ROOT,ad,id,path.join(tmp,'image'),{token});
    // All tests execute as trusted repository code; output is kept out of public logs.
    stage('اختبارات الحارس والبحث والمتصفح');
    const guard=run(process.execPath,['ext/tools/content-guard.js']);
    if (!/TOTAL\/الإجمالي\s*\|\s*4900\s*\|\s*2089\b/.test(guard)) throw Error('أرقام حارس المحتوى لا تطابق 4900 و2089');
    const tests=run(process.execPath,['ext/tools/test-all.js'],{timeout:600000,maxBuffer:20*1024*1024});
    if (!tests.includes('75/75 ناجحة')) throw Error('لم تؤكد اختبارات البحث 75/75');
    run('npm',['run','--prefix','ext','test:agent-browser'],{timeout:180000,maxBuffer:5*1024*1024});
    run(process.execPath,['ext/tools/test-publisher-input.js']);
    stage('إعادة التحقق من التذكرة والصلاحيات');
    await verifyIssue(yemen);
    git(['config','user.name','github-actions[bot]']);git(['config','user.email','41898282+github-actions[bot]@users.noreply.github.com']);
    const paths=['ext/periodic-ads.json','ext/periodic-ads-data.js','ext/periodic-ads-index.json','image-sitemap.xml','sitemap.xml','offers.html',image.slice(1)];
    if(fs.existsSync(path.join(ROOT,'periodic-ads/archive'))) paths.push('periodic-ads/archive');
    if(prepared.inboxFile){const rel=path.relative(ROOT,prepared.inboxFile);fs.unlinkSync(prepared.inboxFile);if(spawnSync('git',['ls-files','--error-unmatch','--',rel],{cwd:ROOT,stdio:'ignore'}).status===0)paths.push(rel);}
    git(['add','-A','--',...paths]);git(['commit','-m',`Publish periodic advertisement ${id}`]);
    const sha=git(['rev-parse','HEAD']);
    stage('دفع التغييرات');
    const direct=ad.mode===AUTO?git(['push','origin','HEAD:refs/heads/main'],true):null;
    if(direct && direct!=='protected' && direct!=='uncertain') {
      await comment(`✅ نجحت الفحوص ودُمج الإعلان في main (${sha.slice(0,7)}). ${prepared.fallback?'استُخدمت صورة المستشفى الافتراضية لأن الصورة لم تُرفق أو تعذر تجهيزها. ':''}جارٍ التحقق من النشر على Cloudflare.`);
      const live=await verifyDeployment(sha,id,image,ad.targetPages);
      const links=`[العروض](https://alanharhospital.com/offers#periodic-ads)${ad.targetPages.includes('index.html')?' · [الرئيسية](https://alanharhospital.com/#periodic-ads)':''} · [الصورة](https://alanharhospital.com${image}) · [خريطة الصور](https://alanharhospital.com/image-sitemap.xml)`;
      await comment(live?`✅ تم التحقق من نشر بيانات الإعلان والصورة على النطاق العام.\n\n${links}`:`⏳ تم الدمج، لكن تعذر تأكيد اكتمال نشر Cloudflare خلال المهلة؛ تحقق من حالة النشر قبل اعتباره منشورًا.\n\n${links}`);
      return;
    }
    if(direct==='uncertain')throw Error('نتيجة الدفع غير مؤكدة؛ افحص main وطلبات السحب قبل الإعادة. لم ننشئ طلبًا احتياطيًا تلقائيًا');
    const existingNow=await api(`/git/ref/heads/${branch}`,{operation:'publication_branch_before_push',allow404:true});
    if(existingNow)throw new SafePublisherError('يوجد فرع سابق لهذا الطلب؛ راجع حالة النشر قبل الإعادة لتجنب التكرار');
    stage('إنشاء طلب مراجعة احتياطي');
    git(['push','origin',`HEAD:refs/heads/${branch}`]);
    const pr=await createPr(branch,ad);
    await comment(`✅ نجحت الفحوص. ${ad.mode===AUTO?'تعذر الدفع المباشر؛ استُخدم طلب سحب احتياطي.':'طلب السحب جاهز للمراجعة.'} ${prepared.fallback?'استُخدمت صورة المستشفى الافتراضية لأن الصورة لم تُرفق أو تعذر تجهيزها.':''}\n\n[افتح طلب السحب وراجعه](${pr.html_url})\n\nلن يُعد الإعلان منشورًا حتى الدمج والتحقق من Cloudflare.${dispatch?' تحقق من النشر يدويًا بعد الدمج.':''}`);
  } catch(e) {
    const detail=e instanceof GitHubRequestError||e instanceof SafePublisherError||SAFE_MESSAGES.has(e.message)?e.message:(phase==='دفع التغييرات'&&String(e.message).startsWith('نتيجة الدفع غير مؤكدة')?e.message:'تعذّر إكمال المرحلة؛ لم تُعرض بيانات الطلب في التشخيص');
    const msg=`❌ لم يكتمل طلب النشر. المرحلة: ${phase}. ${detail}. لم يُؤكَّد النشر؛ راجع حالة main وطلبات السحب قبل إعادة المحاولة.`;
    console.error(msg);
    try {await comment(msg);} catch (reportError) {console.error('تعذر إرسال تعليق الحالة؛ راجع سجل Actions.',reportError instanceof GitHubRequestError?reportError.message:'');}
    process.exitCode=1;
  } finally {if(tmp) fs.rmSync(tmp,{recursive:true,force:true});}
}
main();
