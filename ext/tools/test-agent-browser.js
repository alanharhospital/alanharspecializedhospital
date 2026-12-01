#!/usr/bin/env node
'use strict';
// Optional local smoke test using agent-browser; no patient data or external navigation.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {spawn, spawnSync} = require('child_process');
const chromium = require('@sparticuz/chromium');
const ROOT = path.resolve(__dirname, '../..');
const CLI = path.join(ROOT, 'ext/node_modules/.bin/agent-browser');

(async () => {
  const port = 32000 + Math.floor(Math.random() * 5000);
  const server = spawn(process.execPath, [path.join(__dirname, 'preview-server.js'), String(port)], {cwd:ROOT, stdio:['ignore','pipe','pipe']});
  let env, started = false;
  try {
    await new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(Error('الخادم لم يبدأ')), 10000);
      server.once('exit', code => {clearTimeout(timer); reject(Error('الخادم انتهى: '+code));});
      server.stdout.once('data', () => {clearTimeout(timer); resolve();});
      server.stderr.on('data', c => process.stderr.write(c));
    });
    const lib = process.env.NSS_LIB_DIR || '/tmp/arena-nss/dist/Linux6.1_x86_64_cc_glibc_PTH_64_OPT.OBJ/lib';
    env = {...process.env, AGENT_BROWSER_SESSION:'hospital-test-'+process.pid+'-'+Date.now(),
      AGENT_BROWSER_EXECUTABLE_PATH:await chromium.executablePath(),
      AGENT_BROWSER_ARGS:'--no-sandbox,--disable-dev-shm-usage,--disable-background-networking',
      AGENT_BROWSER_ALLOWED_DOMAINS:'127.0.0.1'};
    if (fs.existsSync(path.join(lib,'libnss3.so'))) env.LD_LIBRARY_PATH=lib+(env.LD_LIBRARY_PATH?':'+env.LD_LIBRARY_PATH:'');
    // Do not inherit browser providers, profiles, remote debugging, plugins or persistence.
    for (const key of Object.keys(env)) {
      if (key.startsWith('AGENT_BROWSER_') && !['AGENT_BROWSER_SESSION','AGENT_BROWSER_EXECUTABLE_PATH','AGENT_BROWSER_ARGS','AGENT_BROWSER_ALLOWED_DOMAINS'].includes(key)) delete env[key];
      if (['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy'].includes(key)) delete env[key];
    }
    function run(...args) {
      const result = spawnSync(CLI,args,{cwd:ROOT,env,encoding:'utf8',timeout:30000});
      if (result.error || result.status !== 0) throw Error('agent-browser '+args[0]+': '+(result.error || result.stderr || result.stdout));
      return result.stdout;
    }
    started = true;
    run('open',`http://127.0.0.1:${port}/`);
    run('set','viewport','375','812');
    assert(run('snapshot','-i').includes('ابحث عن فحص'), 'زر البحث غير موجود');
    run('click','.clinical-trigger');
    assert(run('is','visible','.clinical-dialog').includes('true'), 'النافذة لم تفتح');
    run('fill','#clinical-search-input','CBC');
    run('wait','500');
    const response = run('get','text','.clinical-dialog .ss-panel');
    assert(response.includes('فحص الدم الشامل CBC') && response.includes('نعم'), 'رد CBC غير متوقع');
    run('click','.clinical-close');
    assert(run('is','visible','.clinical-dialog').includes('false'), 'النافذة لم تغلق');
    // Independent contact actions, logo geometry and footer flow at both requested sizes.
    const pages = ['index.html','offers.html','pr.html','clinics.html','doctors.html','units.html','news.html','ancillary.html','404.html','services/'];
    for (const width of [390,1280]) {
      run('set','viewport',String(width),'844');
      for (const page of pages) {
        run('open',`http://127.0.0.1:${port}/${page}`);
        run('wait','.hospital-bot');
        // The legacy FAB has a CSS transition; wait for its final geometry.
        run('wait','400');
        const probe = `(() => {
          document.documentElement.style.scrollBehavior = 'auto';
          const box = e => { if (!e) return null; const r=e.getBoundingClientRect(), s=getComputedStyle(e); return {x:r.x,y:r.y,w:r.width,h:r.height,display:s.display,visibility:s.visibility,position:s.position}; };
          const bot=document.querySelector('.hospital-bot'), number=bot?.querySelector('.hospital-bot-number'), direct=document.querySelector('.floating-bot-btn');
          const header=document.querySelector('header img[src="logo.jpg"]'), footer=document.querySelector('footer img[src="logo.jpg"]');
          const footerElement=document.querySelector('footer'), main=document.querySelector('main');
          const gap=footerElement && main ? footerElement.getBoundingClientRect().top-main.getBoundingClientRect().bottom : null;
          const br=box(bot), dr=box(direct), overlap=br&&dr&&br.x<dr.x+dr.w&&br.x+br.w>dr.x&&br.y<dr.y+dr.h&&br.y+br.h>dr.y;
          const covered=[...document.querySelectorAll('main a[href],main button,main input:not([type="hidden"]),main select,main textarea,main summary')].filter(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&[br,dr].filter(Boolean).some(b=>r.left<b.x+b.w&&r.right>b.x&&r.top<b.y+b.h&&r.bottom>b.y)}).map(el=>el.tagName);
          const missing=[...document.images].filter(i=>!i.getAttribute('width') || !i.getAttribute('height')).map(i=>i.getAttribute('src'));
          const lazyAbove=[...document.images].filter(i=>{const r=i.getBoundingClientRect(),s=getComputedStyle(i);return i.loading==='lazy' && r.width>0 && r.height>0 && r.bottom>0 && r.top<innerHeight && r.right>0 && r.left<innerWidth && s.display!=='none' && s.visibility!=='hidden';}).map(i=>i.getAttribute('src'));
          const d={bot:br, botLazy:bot?.getAttribute('loading'), direct:dr, overlap, covered, link:bot?.getAttribute('href'), number:number?.innerText, numberBox:box(number), robot:!!bot?.querySelector('svg.hospital-bot-robot'), whatsapp:!!bot?.querySelector('svg.hospital-bot-whatsapp'), directLink:direct?.getAttribute('href'), hasDirect:!!document.querySelector('a[href*="967771422070"]'), header:box(header), footer:box(footer), headerLazy:header?.getAttribute('loading'), footerLazy:footer?.getAttribute('loading'), missing, lazyAbove, overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth, gap};
          window.scrollTo(0,document.documentElement.scrollHeight);
          d.afterFooter=footerElement ? document.documentElement.scrollHeight-(footerElement.getBoundingClientRect().bottom+window.scrollY) : null;
          return d;
        })()`;
        const result=JSON.parse(run('eval','--json',probe));
        const d=result.data.result, label=page+' '+width+'px';
        assert(d.bot && d.bot.position==='fixed' && d.bot.display!=='none' && d.bot.visibility==='visible' && d.bot.w>0 && d.bot.h>=47.9, label+' زر البوت: '+JSON.stringify(d.bot));
        { const link=new URL(d.link); assert.equal(link.origin+link.pathname,'https://wa.me/967735539107',label+' رابط البوت'); assert(link.searchParams.get('text')?.includes('مستشفى الأنهار التخصصي'),label+' رسالة الاستفسار'); }
        assert.notEqual(d.botLazy,'lazy',label+' lazy لزر البوت');
        assert(d.number && d.number.includes('735539107') && d.numberBox.display!=='none' && d.numberBox.w>0 && d.robot && d.whatsapp, label+' أيقونات ورقم البوت');
        assert(d.overflow<=1, label+' تجاوز أفقي: '+d.overflow);
        assert.deepStrictEqual(d.missing,[],label+' صور دون أبعاد');
        assert.deepStrictEqual(d.lazyAbove,[],label+' صور أول الشاشة محملة كسولًا');
        assert.deepStrictEqual(d.covered,[],label+' زر البوت يغطي عناصر أول الشاشة');
        if (d.header) {assert(Math.abs(d.header.w-48)<1 && Math.abs(d.header.h-48)<1,label+' شعار الهيدر');assert.notEqual(d.headerLazy,'lazy',label+' lazy للهيدر');}
        if (d.footer) {assert(Math.abs(d.footer.w-55)<1 && Math.abs(d.footer.h-55)<1,label+' شعار الفوتر');assert.notEqual(d.footerLazy,'lazy',label+' lazy للفوتر');}
        if (page==='index.html' || page==='offers.html' || page==='pr.html') {
          assert(d.hasDirect,label+' رابط التواصل المباشر');
          assert(d.gap!==null && d.gap>=-1 && d.gap<=100,label+' فراغ قبل الفوتر '+d.gap);
          assert(d.afterFooter!==null && Math.abs(d.afterFooter)<=2,label+' فراغ بعد الفوتر '+d.afterFooter);
        }
        assert.equal(d.direct,null,label+' يجب إزالة زر 070 العائم');
        assert.equal(JSON.parse(run('eval','--json',"document.querySelectorAll('.hospital-bot').length")).data.result,1,label+' يجب ظهور بوت واحد');
      }
    }
    console.log('✅ الأزرار والشعارات والأبعاد والتذييل: 10 صفحات × جوال 390 وسطح 1280.');
    const scrollTest=spawnSync(process.execPath,[path.join(__dirname,'test-floating-scroll.js'),String(port)],{cwd:ROOT,env,encoding:'utf8',timeout:300000});
    if(scrollTest.stdout) process.stdout.write(scrollTest.stdout);
    if(scrollTest.error || scrollTest.status!==0) throw Error('فحص التمرير وبدون JS: '+(scrollTest.stderr || scrollTest.error));
    run('open',`http://127.0.0.1:${port}/services/`);
    assert(run('snapshot','-i').includes('بحث'), 'صفحة البحث غير متاحة');
    const outside = spawnSync(CLI,['open','https://github.com/'],{cwd:ROOT,env,encoding:'utf8',timeout:30000});
    assert(!outside.error && outside.status !== 0, 'لم يُحظر التصفح الخارجي');
    console.log('✅ agent-browser: الصفحة الرئيسية، فتح وإغلاق البحث، CBC، وصفحة البحث؛ حظر التنقل الخارجي.');
    console.log('الاتصال محصور بالنطاق المحلي 127.0.0.1؛ لم تُستخدم بيانات مرضى.');
  } finally {
    if (started && env) {
      const close = spawnSync(CLI,['close'],{cwd:ROOT,env,encoding:'utf8',timeout:15000});
      if (close.status !== 0) console.error('تعذر إغلاق جلسة المتصفح:',close.stderr || close.error);
    }
    server.kill('SIGTERM');
  }
})().catch(err => {console.error('❌ اختبار agent-browser:',err.stack);process.exitCode=1;});
