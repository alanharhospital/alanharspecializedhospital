#!/usr/bin/env node
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const {build,validate} = require('./build-periodic-ads.js');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const ROOT = path.resolve(__dirname,'../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'hospital-ads-test-'));
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
function put(file, value) {const p=path.join(tmp,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,value);}
function save(items) {put('ext/periodic-ads.json',JSON.stringify({version:1,items}));}
function read(file) {return fs.readFileSync(path.join(tmp,file),'utf8');}
(async()=>{
  let server, browser;
  try {
    for (const f of ['mener.png','women.jpg','teeth.jpg','result.jpg']) put(f,png);
    put('sitemap.xml','<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <!-- ENH:START periodic-ads -->\n  <!-- ENH:END periodic-ads -->\n</urlset>\n');
    put('ext/periodic-ads.js',fs.readFileSync(path.join(ROOT,'ext/periodic-ads.js')));
    put('ext/periodic-ads.css',fs.readFileSync(path.join(ROOT,'ext/periodic-ads.css')));
    put('ext/fonts/fonts.css','');
    put('offers.html','<!doctype html><html><head><meta charset="utf-8"><!-- ENH:START periodic-social --><meta property="og:description" content=""><meta property="og:image" content=""><meta property="og:image:alt" content=""><meta name="twitter:description" content=""><meta name="twitter:image" content=""><!-- ENH:END periodic-social --><script src="ext/periodic-ads-data.js" defer></script><script src="ext/periodic-ads.js" defer></script></head><body><section id="periodic-ads" class="periodic-ads"></section></body></html>');
    put('index.html','<!doctype html><html><head><meta charset="utf-8"><script src="ext/periodic-ads-data.js" defer></script><script src="ext/periodic-ads.js" defer></script></head><body><section id="periodic-ads" class="periodic-ads" data-page="index.html"></section></body></html>');
    save([]);assert.deepStrictEqual(build(tmp,'2026-01-01'),{total:0,current:0,archivePages:0,existing:4});
    assert.equal((read('image-sitemap.xml').match(/<image:image>/g)||[]).length,4);
    let items=[];
    for(let i=1;i<=25;i++) {
      const id='ad-'+String(i).padStart(2,'0'); put(id+'.png',png);
      items.push({id,date:'2025-01-'+String(i).padStart(2,'0'),image:'/'+id+'.png',title:(i===25 || i===13)?'اختبار </script><script>window.bad=1</script>':'إعلان '+i,description:'صورة اختبار '+i+' & نص'});
    }
    items[24].content='تفاصيل <img src=x onerror=alert(1)> & نص';
    items[12].content='تفاصيل الأرشيف <script>bad</script>';
    items[0].targetPages=['offers.html','index.html'];
    items[1].targetPages=['offers.html','index.html'];
    const tied = validate(tmp,{version:1,items:[{...items[1],date:'2025-01-01'},items[0]]},{version:1,items:[]},'2026-01-01');
    assert.deepStrictEqual(tied.map(x=>x.id),['ad-01','ad-02'],'equal dates use stable ID order');
    const timed=validate(tmp,{version:1,items:[{...items[0],date:'2025-01-01',createdAt:'2025-01-01T01:00:00.000Z'},{...items[1],date:'2025-01-01',createdAt:'2025-01-01T02:00:00.000Z'}]},{version:1,items:[]},'2026-01-01');
    assert.deepStrictEqual(timed.map(x=>x.id),['ad-02','ad-01'],'latest request first on the same day');
    assert.throws(()=>validate(tmp,{version:1,items:[{...items[0],createdAt:'2025-01-02T01:00:00.000Z'}]},{version:1,items:[]},'2026-01-01'),/createdAt/);
    save(items.slice(0,12)); assert.deepStrictEqual(build(tmp,'2026-01-01'),{total:12,current:12,archivePages:0,existing:4});
    save(items.slice(0,13)); assert.deepStrictEqual(build(tmp,'2026-01-01'),{total:13,current:12,archivePages:1,existing:4});
    save(items); assert.deepStrictEqual(build(tmp,'2026-01-01'),{total:25,current:12,archivePages:2,existing:4});
    const imageMap=read('image-sitemap.xml'),siteMap=read('sitemap.xml');
    assert.equal((imageMap.match(/<image:image>/g)||[]).length,31);
    assert(read('offers.html').includes('property="og:image" content="https://alanharhospital.com/ad-25.png"'));
    assert(read('offers.html').includes('property="og:description" content="صورة اختبار 25 &amp; نص"'));
    assert(read('offers.html').includes('name="twitter:image" content="https://alanharhospital.com/ad-25.png"'));
    assert(imageMap.includes('<loc>https://alanharhospital.com/</loc>'));
    assert.throws(()=>validate(tmp,{version:1,items:[{...items[0],targetPages:['index.html']}]},{version:1,items:[]},'2026-01-01'),/targetPages/);
    assert.throws(()=>validate(tmp,{version:1,items:[{...items[0],targetPages:['offers.html','unknown.html']}]},{version:1,items:[]},'2026-01-01'),/targetPages/);
    assert.equal((siteMap.match(/<url><loc>/g)||[]).length,2);
    assert(read('periodic-ads/archive/page-1/index.html').includes('/ad-13.png'));
    assert(read('periodic-ads/archive/page-1/index.html').includes('تفاصيل الأرشيف &lt;script&gt;bad&lt;/script&gt;'));
    assert(read('periodic-ads/archive/page-1/index.html').includes('width="1" height="1"'), 'archive image dimensions');
    assert(read('ext/periodic-ads-data.js').includes('"width":1,"height":1'), 'gallery image dimensions');
    assert(read('periodic-ads/archive/page-2/index.html').includes('/ad-01.png'));
    const before=read('image-sitemap.xml');
    save(items.slice(0,24));assert.throws(()=>build(tmp,'2026-01-01'),/cannot be removed/);assert.equal(read('image-sitemap.xml'),before);
    save([...items,{...items[0],id:'bad-date',date:'2025-02-30',image:'/missing.png'}]);assert.throws(()=>build(tmp,'2026-01-01'),/date/);
    save([...items,{...items[0],id:'bad-path',image:'/../mener.png'}]);assert.throws(()=>build(tmp,'2026-01-01'),/image/);
    save([...items,{...items[0],id:'bad-future',date:'2027-01-01'}]);assert.throws(()=>build(tmp,'2026-01-01'),/date/);
    save([...items,{...items[0]}]);assert.throws(()=>build(tmp,'2026-01-01'),/duplicate id/);
    save(items);build(tmp,'2026-01-01');
    const first=read('image-sitemap.xml');build(tmp,'2026-01-01');assert.equal(read('image-sitemap.xml'),first,'build must be deterministic');
    server=http.createServer((req,res)=>{let url=new URL(req.url,'http://localhost');let name=decodeURIComponent(url.pathname).replace(/^\/+/, '');if(!name || name.endsWith('/'))name+='index.html';const file=path.resolve(tmp,name);if(!file.startsWith(tmp+path.sep)){res.writeHead(403);return res.end();}try {let contents=fs.readFileSync(file);res.setHeader('Content-Type',name.endsWith('.js')?'text/javascript':name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.css')?'text/css':name.endsWith('.xml')?'application/xml':'image/png');res.end(contents);}catch(_){res.writeHead(404);res.end();}});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;
    const env={...process.env};const lib=process.env.NSS_LIB_DIR||'/tmp/arena-nss/dist/Linux6.1_x86_64_cc_glibc_PTH_64_OPT.OBJ/lib';if(fs.existsSync(path.join(lib,'libnss3.so')))env.LD_LIBRARY_PATH=lib+(env.LD_LIBRARY_PATH?':'+env.LD_LIBRARY_PATH:'');
    browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true,env});
    const page=await browser.newPage();await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith(`http://127.0.0.1:${port}/`)?r.continue():r.abort());
    await page.goto(`http://127.0.0.1:${port}/offers.html`,{waitUntil:'load'});
    assert.equal(await page.$$('#periodic-ads figure').then(x=>x.length),12);
    assert((await page.$eval('#periodic-ads figure:first-child img',e=>e.getAttribute('src'))).endsWith('/ad-25.png'));
    assert.equal(await page.evaluate(()=>window.bad),undefined,'title must not execute as HTML');
    assert.equal(await page.$eval('#periodic-ads figure:first-child figcaption p',e=>e.textContent),'تفاصيل <img src=x onerror=alert(1)> & نص');
    assert.equal(await page.$$('#periodic-ads figure:first-child figcaption img').then(x=>x.length),0,'post details must be text, not HTML');
    assert(await page.$('#periodic-ads a.periodic-ads-archive-link'));
    const currentSchema=await page.$eval('script[type="application/ld+json"]',e=>JSON.parse(e.textContent));assert.equal(currentSchema.image.length,12);
    await page.goto(`http://127.0.0.1:${port}/index.html`,{waitUntil:'load'});
    assert.equal(await page.$$('#periodic-ads figure').then(x=>x.length),2,'home filters before limit');
    assert((await page.$eval('#periodic-ads figure:first-child img',e=>e.getAttribute('src'))).endsWith('/ad-02.png'));
    assert.equal((await page.$eval('script[type="application/ld+json"]',e=>JSON.parse(e.textContent))).image.length,2);
    assert.equal(await page.$('#periodic-ads a.periodic-ads-archive-link'),null);
    for (const [n,count] of [[1,12],[2,1]]) {
      await page.goto(`http://127.0.0.1:${port}/periodic-ads/archive/page-${n}/`,{waitUntil:'load'});
      assert.equal(await page.$$('.periodic-ads-grid figure').then(x=>x.length),count);
      assert.equal((await page.$eval('script[type="application/ld+json"]',e=>JSON.parse(e.textContent))).image.length,count);
      assert(await page.$('link[rel="canonical"]'));assert.equal(await page.evaluate(()=>window.bad),undefined);
    }
    const xml=await page.evaluate(async u=>{const text=await(await fetch(u)).text();return new DOMParser().parseFromString(text,'application/xml').querySelector('parsererror')===null},`http://127.0.0.1:${port}/image-sitemap.xml`);assert(xml,'invalid image sitemap XML');
    await page.close();
    console.log('✅ إعلانات دورية: 0، 12، 13، 25؛ فرز وأرشيف وخرائط وJSON-LD؛ رفض الحذف والمدخلات غير الآمنة؛ متصفح حقيقي.');
  } finally {if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error('❌ اختبار الإعلانات:',e.stack);process.exitCode=1});
