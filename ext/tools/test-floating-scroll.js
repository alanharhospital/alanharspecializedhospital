'use strict';
// Real browser checks for reachable controls, including the page end and no-JS offers.
const assert = require('assert');
const fs = require('fs');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const port = Number(process.argv[2]);
if (!port) throw Error('Missing local preview port');
const origin = `http://127.0.0.1:${port}`;
const pages = ['index.html','offers.html','pr.html','clinics.html','doctors.html','units.html','news.html','ancillary.html','404.html','services/'];
(async () => {
  const env={...process.env}, lib=process.env.NSS_LIB_DIR || '/tmp/arena-nss/dist/Linux6.1_x86_64_cc_glibc_PTH_64_OPT.OBJ/lib';
  if(fs.existsSync(lib+'/libnss3.so'))env.LD_LIBRARY_PATH=lib+(env.LD_LIBRARY_PATH?':'+env.LD_LIBRARY_PATH:'');
  const browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true,env});
  try {
    let total=0;
    for(const route of pages) {
      const page=await browser.newPage();
      await page.setViewport({width:390,height:844});
      await page.setRequestInterception(true);
      page.on('request',r=>r.url().startsWith(origin+'/')?r.continue():r.abort());
      await page.goto(origin+'/'+route,{waitUntil:'load',timeout:30000});
      await page.waitForSelector('.hospital-bot');
      await page.evaluate(()=>{document.documentElement.style.scrollBehavior='auto';});
      const result=await page.evaluate(async()=>{
        const wait=()=>new Promise(r=>setTimeout(r,130));
        const bot=document.querySelector('.hospital-bot');
        const all=[...document.querySelectorAll('a[href],button,input:not([type="hidden"]),select,textarea,summary')];
        const eligible=all.filter(el=>{
          if(el===bot || bot.contains(el) || el.disabled || el.closest('dialog:not([open]),[hidden],details:not([open]) *:not(summary)')) return false;
          const s=getComputedStyle(el),r=el.getBoundingClientRect();
          return s.display!=='none' && s.visibility!=='hidden' && r.width>0 && r.height>0 && s.position!=='fixed' && el.tabIndex>=0;
        });
        const failures=[];let checked=0,large=[];
        for(const el of eligible){
          el.scrollIntoView({block:'center',inline:'nearest'});await wait();
          let r=el.getBoundingClientRect(),b=bot.getBoundingClientRect();
          if(r.height>innerHeight+1 || r.width>innerWidth+1) {large.push({tag:el.tagName,text:(el.innerText||'').slice(0,60),width:r.width,height:r.height});continue;}
          let visible=false,overlap=true;
          for(const offset of [0,-120,120,-220,220]) {
            if(offset) {el.scrollIntoView({block:'center',inline:'nearest'});window.scrollBy(0,offset);await wait();}
            r=el.getBoundingClientRect();b=bot.getBoundingClientRect();
            visible=r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1;
            overlap=r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top;
            if(visible&&!overlap) break;
          }
          if(!visible || overlap) failures.push({tag:el.tagName,text:(el.innerText||el.name||el.id||'').slice(0,50),rect:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},bot:{top:b.top,bottom:b.bottom},visible,overlap});
          checked++;
        }
        window.scrollTo(0,document.documentElement.scrollHeight);await wait();
        const atEnd=[...document.querySelectorAll('footer a[href],footer button,footer input,footer select,footer textarea')].filter(e=>{let r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'});
        const last=atEnd[atEnd.length-1];
        if(last){const r=last.getBoundingClientRect(),b=bot.getBoundingClientRect();if(r.bottom>innerHeight+1 || (r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top))failures.push({end:true,text:last.innerText,top:r.top,bottom:r.bottom});}
        return {checked,large,failures};
      });
      assert.deepStrictEqual(result.large,[],route+' controls larger than viewport: '+JSON.stringify(result.large));
      assert.deepStrictEqual(result.failures,[],route+' unreachable controls: '+JSON.stringify(result.failures));
      total+=result.checked;console.log(`✅ ${route}: ${result.checked} controls scrollable; footer end accessible`);
      await page.close();
    }
    const page=await browser.newPage();await page.setViewport({width:390,height:844});await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith(origin+'/')?r.continue():r.abort());
    await page.goto(origin+'/offers.html',{waitUntil:'load'});
    const bot=await page.$eval('a.hospital-bot',e=>({href:e.getAttribute('href'),position:getComputedStyle(e).position,number:e.querySelector('.hospital-bot-number').innerText,icons:[...e.querySelectorAll('.hospital-bot-icons[aria-hidden="true"] svg')].map(i=>{const r=i.getBoundingClientRect(),s=getComputedStyle(i);return r.width>0&&r.height>0&&s.visibility==='visible'&&s.display!=='none'}),visibility:getComputedStyle(e).visibility,display:getComputedStyle(e).display}));
    {const link=new URL(bot.href);assert.equal(link.origin+link.pathname,'https://wa.me/967735539107');assert(link.searchParams.get('text').includes('العروض'));}assert.equal(bot.position,'fixed');assert(bot.number.includes('735539107')&&bot.icons.length===2&&bot.icons.every(Boolean)&&bot.visibility==='visible'&&bot.display!=='none');
    await page.close();console.log(`✅ scroll: ${total} interactive controls; offers bot SVG and number without JS`);
  } finally {await browser.close();}
})().catch(err=>{console.error('❌ scroll/no-JS:',err.stack);process.exitCode=1;});
