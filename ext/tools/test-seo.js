'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'../..'),port=29000+Math.floor(Math.random()*1000),origin=`http://127.0.0.1:${port}`;
const pages=['index.html','offers.html','clinics.html','doctors.html','units.html','ancillary.html','news.html','pr.html','404.html','services/'];
(async()=>{let browser,server=spawn(process.execPath,[path.join(__dirname,'preview-server.js'),String(port)],{cwd:root,stdio:['ignore','pipe','pipe']});
try{
 await new Promise((resolve,reject)=>{let t=setTimeout(()=>reject(Error('server timeout')),10000);server.once('exit',c=>reject(Error('server exit '+c)));server.stdout.once('data',()=>{clearTimeout(t);resolve()})});
 const env={...process.env},lib=process.env.NSS_LIB_DIR||'/tmp/arena-nss/dist/Linux6.1_x86_64_cc_glibc_PTH_64_OPT.OBJ/lib';if(fs.existsSync(lib+'/libnss3.so'))env.LD_LIBRARY_PATH=lib+(env.LD_LIBRARY_PATH?':'+env.LD_LIBRARY_PATH:'');
 browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true,env});
 const doctorsByPage={};
 for(const route of pages){let p=await browser.newPage();try{await p.setRequestInterception(true);p.on('request',r=>r.url().startsWith(origin+'/')?r.continue():r.abort());await p.goto(origin+'/'+route,{waitUntil:'load'});
 const x=await p.evaluate(()=>({meta:Object.fromEntries(['og:title','og:description','og:image','og:url','og:locale'].map(k=>[k,[...document.querySelectorAll('meta[property="'+k+'"]')].map(e=>e.content)])),tw:[...document.querySelectorAll('meta[name="twitter:card"]')].map(e=>e.content),llms:document.querySelector('link[rel="llms"]')?.getAttribute('href'),json:[...document.querySelectorAll('script[type="application/ld+json"]')].map(e=>JSON.parse(e.textContent)),noindex:document.querySelector('meta[name="robots"]')?.content,visible:document.querySelector('main')?.innerText||'',ids:[...document.querySelectorAll('[id]')].map(e=>e.id)}));
 for(const [key,values] of Object.entries(x.meta)){assert.equal(values.length,1,route+' duplicate/missing '+key);assert(values[0],route+' empty '+key)}assert.equal(x.meta['og:locale'][0],'ar_YE');assert(x.tw.length===1&&['summary','summary_large_image'].includes(x.tw[0]),route+' twitter card');assert.equal(x.llms,'/llms.txt');
 const visit=(n)=>n&&typeof n==='object'?[n,...Object.values(n).flatMap(visit)]:[];let nodes=x.json.flatMap(visit);const has=t=>nodes.some(n=>Array.isArray(n['@type'])?n['@type'].includes(t):n['@type']===t);assert(has('Hospital'),route+' hospital missing');assert(has('BreadcrumbList'),route+' breadcrumb missing');assert(!has('GeoCoordinates')&&!has('AggregateRating'),route+' unverified structured data');
 if(['404.html','services/'].includes(route)) assert(x.noindex.includes('noindex'),route+' noindex lost');
 const isType=(n,t)=>Array.isArray(n['@type'])?n['@type'].includes(t):n['@type']===t;
 if(['index.html','doctors.html'].includes(route)){
  const doctors=nodes.filter(n=>isType(n,'Person')&&isType(n,'Physician'));assert.equal(doctors.length,route==='index.html'?9:8,route+' doctor count');
  assert.equal(new Set(doctors.map(d=>d['@id'])).size,doctors.length);for(const d of doctors){assert(x.visible.includes(d.name),route+' doctor not visible: '+d.name);assert(d['@id']&&d.worksFor?.['@id']==='https://alanharhospital.com/#hospital');assert(!d.name.includes('عمار القحوي'));}doctorsByPage[route]=doctors.map(d=>d['@id']);
 }
 if(route==='clinics.html'){
  const clinics=nodes.filter(n=>isType(n,'MedicalClinic'));assert.equal(clinics.length,7);assert.equal(new Set(clinics.map(c=>c['@id'])).size,7);
  for(const c of clinics){assert(x.visible.includes(c.name),'clinic name not visible');assert.equal(c.parentOrganization['@id'],'https://alanharhospital.com/#hospital');assert(!c.address&&!c.openingHours&&!c.telephone,'unsupported clinic attributes');assert(x.ids.includes(new URL(c['@id']).hash.slice(1)),'clinic anchor missing');}
 }
 for(const n of nodes.filter(n=>isType(n,'MedicalProcedure'))) assert(x.visible.includes(n.name),route+' procedure not visible: '+n.name);
 if(route==='offers.html'){let og=x.meta['og:image'][0],ads=JSON.parse(fs.readFileSync(path.join(root,'ext/periodic-ads.json')));assert(ads.items.some(i=>og==='https://alanharhospital.com'+i.image),'social image missing from ads');
 const visibleFAQ=await p.$$eval('#faq details',els=>els.map(e=>[e.querySelector('summary').textContent.trim(),e.querySelector('p').textContent.trim()]));let faq=nodes.find(n=>n['@type']==='FAQPage');for(const q of faq.mainEntity){assert(visibleFAQ.some(([question,answer])=>question===q.name&&answer===q.acceptedAnswer.text),'FAQ must match visible text: '+q.name);}
 await p.$eval('#offer-surgery',el=>{document.documentElement.style.scrollBehavior='auto';el.scrollIntoView({block:'center'})});await new Promise(r=>setTimeout(r,300));let href=await p.$eval('.hospital-bot',e=>e.href);let u=new URL(href);assert.equal(u.origin+u.pathname,'https://wa.me/967735539107');assert(u.searchParams.get('text').includes('باقة عمليات الزائدة'),href);
 let direct=await p.$eval('#offer-surgery a.btn-wa',e=>e.href);assert(direct.includes('967771422070'),'direct bookings must remain separate');}
 }finally{await p.close();}}
 for(const id of doctorsByPage['doctors.html']) assert(doctorsByPage['index.html'].includes(id),'doctor IDs must match across pages');
 const robots=fs.readFileSync(path.join(root,'robots.txt'),'utf8');for(const agent of ['Googlebot','Bingbot','OAI-SearchBot','ChatGPT-User','PerplexityBot','Applebot','Bytespider','CCBot'])assert(robots.includes('User-agent: '+agent));
 assert(robots.includes('https://alanharhospital.com/sitemap.xml')&&robots.includes('https://alanharhospital.com/image-sitemap.xml'));for(const f of ['llms.txt','llms-full.txt'])assert(fs.readFileSync(path.join(root,f),'utf8').includes('https://wa.me/967735539107'));
 console.log('✅ SEO: 10 pages metadata/JSON-LD, deep link, direct booking, robots, llms and social preview');
 }finally{if(browser)await browser.close();server.kill('SIGTERM')}
})().catch(e=>{console.error('❌ SEO:',e.stack);process.exitCode=1});
