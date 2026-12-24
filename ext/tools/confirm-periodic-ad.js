#!/usr/bin/env node
'use strict';
const fs=require('fs');
const event=JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
const pr=event.pull_request, repo=process.env.GITHUB_REPOSITORY, token=process.env.GITHUB_TOKEN;
if(!pr || !pr.merged || pr.base.ref!=='main' || pr.head.repo.full_name!==repo || pr.user.login!=='github-actions[bot]' || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error('Invalid PR context');
const m=/^publish-periodic-ad-(\d+)$/.exec(pr.head.ref);
if(!m || !/^[0-9a-f]{40}$/.test(pr.merge_commit_sha)) throw Error('Invalid publisher PR');
const number=Number(m[1]), id=`issue-${number}`, sha=pr.merge_commit_sha;
const base=`https://api.github.com/repos/${repo}`;
const headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'hospital-ad-publisher'};
async function api(route,opts={}) {const r=await fetch(base+route,{...opts,headers:{...headers,...(opts.body?{'Content-Type':'application/json'}:{})},signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error(`GitHub HTTP ${r.status}`);return r.json();}
async function comment(body) {await api(`/issues/${number}/comments`,{method:'POST',body:JSON.stringify({body})});}
(async()=>{
  const issue=await api(`/issues/${number}`); if(!issue.title.startsWith('[نشر إعلان]'))throw Error('Issue is not a publisher request');
  const data=JSON.parse(fs.readFileSync('ext/periodic-ads.json','utf8')); const ad=data.items.find(x=>x.id===id);
  if(!ad || !/^\/ext\/media\/periodic-ad-\d+\.webp$/.test(ad.image)) throw Error('Advertisement not found');
  const deadline=Date.now()+6*60*1000;let live=false;
  while(Date.now()<deadline) {
    try {
      const checks=await api(`/commits/${sha}/check-runs?per_page=100`);
      if(checks.check_runs.some(c=>c.name==='Cloudflare Pages' && c.status==='completed' && c.conclusion==='success')) {
        const q=`?publisher-check=${sha}`;
        const [r,img,map,bundle]=await Promise.all([fetch('https://alanharhospital.com/ext/periodic-ads.json'+q,{signal:AbortSignal.timeout(15000)}),fetch('https://alanharhospital.com'+ad.image+q,{method:'HEAD',signal:AbortSignal.timeout(15000)}),fetch('https://alanharhospital.com/image-sitemap.xml'+q,{signal:AbortSignal.timeout(15000)}),fetch('https://alanharhospital.com/ext/periodic-ads-data.js'+q,{signal:AbortSignal.timeout(15000)})]);
        if(r.ok && img.ok && (img.headers.get('content-type')||'').startsWith('image/webp') && map.ok && bundle.ok && (await r.json()).items.some(x=>x.id===id && x.image===ad.image) && (await map.text()).includes('https://alanharhospital.com'+ad.image) && (await bundle.text()).includes(id)){live=true;break;}
      }
    }catch(_){}
    await new Promise(resolve=>setTimeout(resolve,15000));
  }
  const links=`[العروض](https://alanharhospital.com/offers#periodic-ads)${(ad.targetPages||[]).includes('index.html')?' · [الرئيسية](https://alanharhospital.com/#periodic-ads)':''} · [الصورة](https://alanharhospital.com${ad.image}) · [خريطة الصور](https://alanharhospital.com/image-sitemap.xml)`;
  await comment(`${live?'✅ تم التحقق من نشر بيانات الإعلان والصورة وخريطة الصور على النطاق العام.':'⏳ دُمج طلب السحب، لكن لم يُؤكد نشر Cloudflare خلال المهلة؛ تحقق من النشر يدويًا.'}\n\n${links}`);
})().catch(async e=>{try{await comment('⚠️ دُمج طلب السحب، لكن تعذر التحقق من حالة الإعلان آليًا. يرجى فحص النشر يدويًا.');}catch(_){}console.error('Confirmation failed:',e.message);process.exitCode=1;});
