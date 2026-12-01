'use strict';
const assert=require('assert'),http=require('http'),fs=require('fs'),path=require('path');
const puppeteer=require('puppeteer-core'),chromium=require('@sparticuz/chromium');
const root=path.resolve(__dirname,'../..');let revision='one',posts=0,networkDown=false;
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.woff2':'font/woff2','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
 if(networkDown){req.socket.destroy();return;}
 const u=new URL(req.url,'http://localhost');if(req.method==='POST'){posts++;res.writeHead(200);return res.end('posted');}
 if(u.pathname==='/api/private'){res.writeHead(200,{'Content-Type':'application/json'});return res.end('{"secret":"test"}');}
 if(u.pathname==='/style.css'&&u.search==='?v=999'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('wrong type');}
 if(u.pathname==='/ext/brand.css'&&u.search==='?v=999'){res.writeHead(200,{'Content-Type':'text/css','Cache-Control':'private'});return res.end('private');}
 if(u.pathname==='/ext/fixes.css'&&u.search==='?v=321'){res.writeHead(200,{'Content-Type':'text/css'});return res.end('/* '+revision+' */');}
 const p=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(root+path.sep)){res.writeHead(403);return res.end();}try{const b=fs.readFileSync(p);res.writeHead(200,{'Content-Type':types[path.extname(p)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(b);}catch(_){res.writeHead(404);res.end('not found');}
});
(async()=>{let browser;await new Promise(r=>server.listen(0,'127.0.0.1',r));let origin='http://127.0.0.1:'+server.address().port;
 try{
 const env={...process.env},lib=process.env.NSS_LIB_DIR||'/tmp/arena-nss/dist/Linux6.1_x86_64_cc_glibc_PTH_64_OPT.OBJ/lib';if(fs.existsSync(lib+'/libnss3.so'))env.LD_LIBRARY_PATH=lib+(env.LD_LIBRARY_PATH?':'+env.LD_LIBRARY_PATH:'');
 browser=await puppeteer.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true,env});const page=await browser.newPage();await page.setCacheEnabled(false);
 await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith(origin+'/')?r.continue():r.abort());
 await page.goto(origin+'/',{waitUntil:'load'});await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{timeout:15000});
 let value=await page.evaluate(async()=>{const get=async(u,opt)=>{let r=await fetch(u,opt);return r.text()};return {first:await get('/ext/fixes.css?v=321'),ad:await get('/ext/periodic-ads-data.js'),html:await get('/offers.html'),api:await get('/api/private'),post:await get('/post',{method:'POST'}),wrong:await get('/style.css?v=999'),private:await get('/ext/brand.css?v=999'),query:await get('/ext/fixes.css?patient=secret')}});
 assert(value.first.includes('one'));assert(value.ad.includes('PeriodicAds'));assert(value.html.includes('العروض'));assert(value.api.includes('secret'));assert.equal(value.post,'posted');assert.equal(posts,1);assert.equal(value.wrong,'wrong type');assert.equal(value.private,'private');revision='two';
 assert((await page.evaluate(()=>fetch('/ext/fixes.css?v=321').then(r=>r.text()))).includes('two'));
 let keys=await page.evaluate(async()=>{let out=[];for(let key of await caches.keys()){let c=await caches.open(key);for(let r of await c.keys())out.push(new URL(r.url).pathname+new URL(r.url).search)}return out});
 assert(keys.includes('/ext/fixes.css?v=321'));for(const bad of ['/ext/periodic-ads-data.js','/offers.html','/api/private','/post','/style.css?v=999','/ext/brand.css?v=999','/ext/fixes.css?patient=secret'])assert(!keys.includes(bad),'cached '+bad);
 networkDown=true;
 let offline=await page.evaluate(async()=>{let tryFetch=async url=>{try{let r=await fetch(url);return await r.text()}catch(e){return 'NETWORK_ERROR'}};return {static:await tryFetch('/ext/fixes.css?v=321'),ad:await tryFetch('/ext/periodic-ads-data.js'),html:await tryFetch('/offers.html'),uncached:await tryFetch('/ext/brand.css?v=999'),api:await tryFetch('/api/private')}});
 assert(offline.static.includes('two'));for(const k of ['ad','html','uncached','api'])assert.equal(offline[k],'NETWORK_ERROR',k+' must not serve stale data');
 let response=await page.goto(origin+'/offers.html',{waitUntil:'load'});if(response)assert.equal(response.status(),503);assert((await page.content()).includes('تعذر الاتصال'));assert(!(await page.content()).includes('العروض الحالية'));
 networkDown=false;response=await page.reload({waitUntil:'load'});if(response)assert.equal(response.status(),200);assert((await page.content()).includes('العروض الحالية'));
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json')));assert.equal(manifest.start_url,'./');for(const icon of manifest.icons)assert(fs.existsSync(path.join(root,icon.src)));
 console.log('✅ PWA: network-first static refresh, offline static fallback, no stale HTML/ads, offline notice, private/API/POST/type exclusions and recovery');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error('❌ PWA:',e.stack);process.exitCode=1});
