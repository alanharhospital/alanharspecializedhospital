#!/usr/bin/env node
'use strict';
const path=require('path'), fs=require('fs'), assert=require('assert'), {spawn}=require('child_process');
const ROOT=path.resolve(__dirname,'../..'), puppeteer=require('puppeteer-core'), chromium=require('@sparticuz/chromium');
(async()=>{
  const port=29000+Math.floor(Math.random()*3000), server=spawn(process.execPath,[path.join(__dirname,'preview-server.js'),String(port)],{cwd:ROOT,stdio:['ignore','pipe','pipe']});
  let browser;
  try {
    await new Promise((resolve,reject)=>{let t=setTimeout(()=>reject(Error('الخادم لم يبدأ')),10000);server.once('exit',()=>reject(Error('الخادم انتهى')));server.stdout.once('data',()=>{clearTimeout(t);resolve()});});
    let env={...process.env};const lib=process.env.NSS_LIB_DIR||'/tmp/arena-nss/dist/Linux6.1_x86_64_cc_glibc_PTH_64_OPT.OBJ/lib';if(fs.existsSync(path.join(lib,'libnss3.so')))env.LD_LIBRARY_PATH=lib+(env.LD_LIBRARY_PATH?':'+env.LD_LIBRARY_PATH:'');
    browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true,env});
    // The removed directory pages and the standalone search page no longer host this dialog.
    const routes=['/','/doctors.html','/offers.html','/clinics.html','/units.html','/ancillary.html','/pr.html','/news.html','/404.html'];
    for(const route of routes){
      const page=await browser.newPage(), errors=[];
      await page.setViewport({width:375,height:812,isMobile:true,hasTouch:true});
      await page.setRequestInterception(true); page.on('request',r=>r.url().startsWith('https://fonts.googleapis.com/')?void r.respond({status:200,contentType:'text/css',body:''}):void r.continue());
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(`http://127.0.0.1:${port}`+route,{waitUntil:'domcontentloaded'});
      await page.waitForSelector('.clinical-trigger'); await page.click('.clinical-trigger');
      assert(await page.$eval('.clinical-dialog',el=>el.open),route+' dialog');
      await page.$eval('.clinical-dialog input',el=>{el.value='16 حاضنة أطفال';el.dispatchEvent(new Event('input',{bubbles:true}));});
      await page.waitForFunction(()=>document.querySelector('.clinical-dialog .ss-panel')?.textContent.trim(),{timeout:5000});
      let short=await page.$eval('.clinical-dialog .ss-panel',el=>el.textContent);
      assert(!short.includes('16 حاضنة أطفال في وحدة العناية') && !(await page.$('.clinical-dialog .ss-option[data-id="SVC-0003"]')),route+' عبارة مختصرة لا تعرض 0003');
      await page.$eval('.clinical-dialog input',el=>{el.value='16 حاضنة أطفال في وحدة العناية بحديثي الولادة ورعاية الخدج (NICU)';el.dispatchEvent(new Event('input',{bubbles:true}));});
      await page.waitForFunction(()=>document.querySelector('.clinical-dialog .ss-panel')?.textContent.includes('16 حاضنة أطفال في وحدة العناية'),{timeout:5000});
      let text=await page.$eval('.clinical-dialog .ss-panel',el=>el.textContent);
      assert(text.includes('مذكور في قائمة خدماتنا')&&!text.includes('يتوفر لدينا'),route+' listed');
      assert.equal(await page.$eval('.clinical-dialog .ss-panel a',a=>new URL(a.href).hostname),'wa.me');
      await page.click('.clinical-close');assert(!(await page.$eval('.clinical-dialog',el=>el.open)));
      assert(await page.$eval('.clinical-trigger',el=>el.getBoundingClientRect().height>=48),route+' touch target');
      const shortButtons = await page.$$eval('button, [role="button"], input[type="button"], input[type="submit"]', els => els.filter(el=>{let r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>0 && r.height>0 && s.visibility!=='hidden' && r.height<47.9}).map(el=>el.outerHTML.slice(0,120)));
      assert.deepStrictEqual(shortButtons,[],route+' أزرار أصغر من 48px');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),route+' overflow');
      assert.deepStrictEqual(errors,[],route+' JS errors');
      console.log('✅ تجربة البحث الفوري: '+route);
      if(route==='/'){
        assert.equal(await page.$$eval('[data-clinic-chips] button',x=>x.length),7);
        for (let i=0;i<7;i++) {
          await page.click(`[data-clinic-chips] button:nth-child(${i+1})`);
          let clinic=await page.$eval('[data-clinic-card]',x=>x.textContent);
          assert(clinic.includes('الاختصاصي')&&clinic.includes('8–1')&&clinic.includes('تأكيد'));
          if (i===0) assert(clinic.includes('جمال العنسي'));
          assert((await page.$eval('[data-clinic-card] a',a=>a.href)).includes('wa.me/967771422070'));
        }
        assert.equal(await page.$$eval('.clinical-section details',x=>x.length),5);
        await page.click('.clinical-section details summary'); assert(await page.$eval('.clinical-section details',x=>x.open));
        assert(await page.evaluate(()=>[...document.querySelectorAll('script[type="application/ld+json"]')].some(s=>{try{return JSON.parse(s.textContent)['@type']==='FAQPage'}catch(e){return false}})));
        let img=await page.evaluate(()=>getComputedStyle(document.querySelector('.hero')).backgroundImage);assert(img.includes('above-700-q68-v1.webp') && img.includes('above-960.webp'),img);
        await page.$eval('picture img[src="icu.jpg"]',i=>i.scrollIntoView());
        await page.waitForFunction(()=>{const i=document.querySelector('picture img[src="icu.jpg"]');return i.complete&&i.naturalWidth>0},{timeout:10000});
        const loaded=await page.$eval('picture img[src="icu.jpg"]',async i=>{await i.decode();return i.currentSrc});assert(['/ext/media/icu-480.webp','/ext/media/icu-960.webp','/ext/media/icu-1600.webp'].some(s=>loaded.endsWith(s)),loaded);
        console.log('✅ العيادات والأسئلة والصورة المحسنة');
      }
      // Removed directory sharing is tested separately against retained offer links.
      await page.close();
    }
    // Exercise non-modal fallback and repeated shortcut without losing the opener.
    {
      const page=await browser.newPage();
      await page.evaluateOnNewDocument(()=>{HTMLDialogElement.prototype.showModal=undefined;HTMLDialogElement.prototype.close=undefined;});
      await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith('https://fonts.googleapis.com/')?void r.respond({status:200,contentType:'text/css',body:''}):void r.continue());
      await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
      await page.click('.clinical-trigger');
      await page.keyboard.down('Control');await page.keyboard.press('k');await page.keyboard.up('Control');
      await page.$eval('.clinical-close',el=>el.click());
      assert(!(await page.$eval('.clinical-dialog',el=>el.open)),'fallback dialog remains open');
      assert(await page.$eval('.clinical-trigger',el=>document.activeElement===el),'fallback must restore focus to opener');
      await page.close();console.log('✅ استعادة التركيز في المتصفح البديل');
    }
    // Rejected requests for an old selection must not affect the current clinic.
    {
      const page=await browser.newPage();
      await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith('https://fonts.googleapis.com/')?void r.respond({status:200,contentType:'text/css',body:''}):void r.continue());
      await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
      await page.evaluate(()=>{window.ServicesSearchData.contact=null;window.pendingContacts=[];window.fetch=()=>new Promise((resolve,reject)=>pendingContacts.push({resolve,reject}));});
      await page.$eval('[data-clinic-chips] button:nth-child(1)',el=>el.click());
      await page.$eval('[data-clinic-chips] button:nth-child(2)',el=>el.click());
      await page.evaluate(()=>{pendingContacts[0].reject(Error('old request'));pendingContacts[1].resolve({ok:true,json:()=>Promise.resolve({whatsappNumber:'967771422070'})});});
      await page.waitForSelector('[data-clinic-card] a');
      assert(!(await page.$eval('[data-clinic-card]',el=>el.textContent.includes('تعذر تحميل رابط الحجز'))),'old failure leaked into current selection');
      await page.$eval('[data-clinic-chips] button:nth-child(3)',el=>el.click());
      await page.evaluate(()=>pendingContacts[2].reject(Error('current request')));
      await page.waitForFunction(()=>document.querySelector('[data-clinic-card]').textContent.includes('تعذر تحميل رابط الحجز'));
      await page.close();console.log('✅ عزل نتائج طلبات العيادات');
    }
  }finally{if(browser)await browser.close();server.kill('SIGTERM');}
})().catch(e=>{console.error('❌ اختبار الواجهة:',e.stack);process.exitCode=1});
