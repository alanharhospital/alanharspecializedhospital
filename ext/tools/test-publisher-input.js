#!/usr/bin/env node
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),{Readable}=require('stream'),{execFileSync}=require('child_process');
const {parse,parseDispatch,imageUrl,validDate,authorized,authorizedReopener,verifyIssueSnapshot,AUTO,REVIEW}=require('./publisher-input');
const image=require('./publisher-image');
const names=['صفحة النشر','طريقة اعتماد النشر','عنوان المنشور','تفاصيل المنشور','وصف الصورة','تاريخ المناسبة','صورة المنشور'];
const url='https://github.com/user-attachments/assets/11111111-2222-3333-4444-555555555555';
const base=['offers.html',AUTO,'جمعة مباركة','_No response_','تهنئة يوم الجمعة','_No response_',`![image](${url})`];
const body=fields=>names.map((n,i)=>`### ${n}\n\n${fields[i]}\n`).join('\n');const today='2026-11-26';
(async()=>{
 const template=fs.readFileSync(path.join(__dirname,'../../.github/ISSUE_TEMPLATE/publish-periodic-ad.yml'),'utf8');
 for(const [id,type] of [['target_pages','dropdown'],['publish_mode','dropdown'],['ad_title','input'],['ad_description','textarea'],['ad_image','textarea']])assert(template.includes(`- type: ${type}\n    id: ${id}\n`),id);
 assert(/id: ad_description[\s\S]*?render: text/.test(template));assert(/id: ad_image[\s\S]*?required: false/.test(template));
 let result=parse(body(base),today);assert.deepStrictEqual(result.targetPages,['offers.html']);assert.equal(result.mode,AUTO);assert.equal(result.occasionDate,today);assert.equal(result.imageUrl,url);
 for(const attachment of [`<img width="800" height="400" alt="صورة" src="${url}" />`,`![image](${url})`,`[attachment](${url})`,url]){let x=[...base];x[3]='نص المنشور '+attachment;x[4]='_No response_';x[6]='_No response_';let ad=parse(body(x),today);assert.equal(ad.imageUrl,url);assert.equal(ad.content,'نص المنشور');assert.equal(ad.description,'نص المنشور');}
 let x=[...base];x[4]='_No response_';x[6]='_No response_';assert.equal(parse(body(x),today).description,'جمعة مباركة');assert.equal(parse(body(x),today).source,null);
 let legacy=body(base).replace('### صورة المنشور','### رفع الصورة')+'\n### إرفاق الصورة البديل\n\n_No response_\n';assert.equal(parse(legacy,today).imageUrl,url);
 for(const u of ['https://github.com/user-attachments/files/12345/photo.png','https://github.com/user/repo/assets/123/abcdef-a1','https://user-images.githubusercontent.com/123/test.png','https://private-user-images.githubusercontent.com/123/a.png?sig=1','https://objects.githubusercontent.com/123/a.png?X-Amz-Signature=1','https://camo.githubusercontent.com/123/a.png','https://example.com/image.jpg'])assert(imageUrl(u),u);
 for(const u of ['http://example.com/image','https://localhost/a','https://example.com:8443/a','https://github.com@evil.example/a'])assert(!imageUrl(u),u);
 assert(authorized('OWNER','admin'));assert(authorized('MEMBER','write'));assert(!authorized('MEMBER','read'));assert(!validDate('2026-02-30'));assert(validDate('2024-02-29'));
 assert(authorizedReopener({id:123,login:'owner'},{permission:'write',user:{id:123}}));assert(!authorizedReopener({id:123,login:'owner'},{permission:'read',user:{id:123}}));assert(!authorizedReopener({id:123,login:'owner'},{permission:'admin',user:{id:124}}));assert(!authorizedReopener({id:123,login:'../bad'},{permission:'admin',user:{id:123}}));
 for(const [i,v] of [[0,'index.html'],[1,'approve all'],[2,''],[5,'2026-02-30'],[3,'<b>bad</b>']]){let fields=[...base];fields[i]=v;assert.throws(()=>parse(body(fields),today));}
 x=[...base];x[3]=`![one](${url})`;assert.throws(()=>parse(body(x),today),/صورة واحدة/);x=[...base];x[6]='Uploading photo.png…';assert(parse(body(x),today).imageFailed);
 assert.throws(()=>parse(body(base)+'\n### عنوان المنشور\n\nInjection\n',today));
 const dispatch=parseDispatch({title:'تجربة',details:'تفاصيل',pages:'offers.html, index.html',mode:REVIEW,image:'photo.png'},today);assert.equal(dispatch.source.value,'ext/media/inbox/photo.png');assert.deepStrictEqual(dispatch.targetPages,['offers.html','index.html']);
 const modern=['offers.html (صفحة العروض فقط - الافتراضي)','direct (نشر تلقائي مباشر بعد نجاح الفحوصات - الافتراضي)','تجربة','```text\nتفاصيل قبل\n<!-- Failed to upload "IMG-20261204-WA0001.jpg" -->\nتفاصيل بعد\n```','_No response_','_No response_','<!-- Failed to upload "IMG-20261204-WA0001.jpg" -->'];
 let fresh=parse(body(modern),today);assert.equal(fresh.mode,AUTO);assert.equal(fresh.content,'تفاصيل قبل تفاصيل بعد');assert(!fresh.description.includes('Failed'));assert(fresh.imageFailed&&fresh.useDefault&&fresh.source===null);
 let modernReview=[...modern];modernReview[0]='offers.html, index.html (صفحة العروض والرئيسية معاً)';modernReview[1]='pr (طلب مراجعة عبر Pull Request)';modernReview[3]='```text\nتفاصيل آمنة\n```';modernReview[6]='_No response_';fresh=parse(body(modernReview),today);assert.equal(fresh.mode,REVIEW);assert.deepStrictEqual(fresh.targetPages,['offers.html','index.html']);assert.equal(fresh.content,'تفاصيل آمنة');assert(fresh.useDefault);
 for(const broken of ['data:image/webp;base64,@@@','<script>bad</script>','http://example.com/a.jpg','Uploading photo.png…']){const f=[...modernReview];f[6]=broken;const ad=parse(body(f),today);assert(ad.imageFailed&&ad.useDefault);}
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hospital-publisher-test-'));
 try {
  const media=path.join(tmp,'ext/media');fs.mkdirSync(path.join(media,'inbox'),{recursive:true});fs.copyFileSync(path.join(__dirname,'../media/above-700-q68-v1.webp'),path.join(media,'above-700-q68-v1.webp'));
  for(const [size,fmt] of [['1x1','PNG'],['10x50','JPEG'],['50x10','GIF'],['50x30','WEBP'],['5100x5100','PNG']]){
   const source=path.join(tmp,'source-'+size+'.'+fmt.toLowerCase()),out=path.join(tmp,'out-'+size+'.webp');execFileSync('convert',['-size',size,'xc:white',source],{timeout:120000});const meta=image.convert(source,out);assert.equal(meta.sourceFormat,fmt);assert(meta.width<=1600&&meta.height<=1600);assert.equal(image.signature(fs.readFileSync(out)),'WEBP');
  }
  for(const [mime,file] of [['jpeg','source-10x50.jpeg'],['webp','source-50x30.webp']]){
   const raw=fs.readFileSync(path.join(tmp,file)).toString('base64'),folded=raw.replace(/(.{64})/g,'$1\n ');let fields=[...base];fields[6]='data:image/'+mime+';base64, '+folded;const ad=parse(body(fields),today);assert.equal(ad.source.kind,'inline');let input=path.join(tmp,'inline-'+mime);await image.prepare(tmp,ad.source,input);let out=path.join(tmp,'inline-'+mime+'.webp'),info=image.convert(input,out);assert(info.width>0&&info.height>0);
   fields[6]='_No response_';fields[3]='نص المنشور\n\ndata:image/'+mime+';base64, '+folded;assert.equal(parse(body(fields),today).source.kind,'inline');
  }
  await assert.rejects(image.prepare(tmp,{kind:'inline',mime:'jpeg',value:fs.readFileSync(path.join(tmp,'source-50x30.webp')).toString('base64')},path.join(tmp,'mismatch')),/توقيع/);
  const modernWebp=fs.readFileSync(path.join(tmp,'source-50x30.webp')).toString('base64'),f=[...modernReview];f[6]='data:image/webp;base64,'+modernWebp;fresh=parse(body(f),today);assert.equal(fresh.source.kind,'inline');assert(!fresh.useDefault);
  const fold=modernWebp.replace(/(.{28})/g,'$1\r\n   '),formatting=[...f];formatting[6]='data:image/webp;base64,  \r\n '+fold;
  const original={state:'open',title:'[نشر إعلان]',user:{id:123,login:'owner'},author_association:'OWNER',body:body(f)}, current={...original,body:'  \r\n'+body(formatting).replace(/(?<!\r)\n/g,'\r\n')+'  \r\n',title:'  [نشر إعلان]  '};
  const checked=verifyIssueSnapshot(original,current,today);assert.equal(checked.source.value,modernWebp);
  const input=path.join(tmp,'snapshot-inline'),out=path.join(tmp,'snapshot-inline.webp');await image.prepare(tmp,checked.source,input);assert(image.convert(input,out).width>0);
  assert.throws(()=>verifyIssueSnapshot(original,{...current,state:'closed'},today),/مغلقة/);
  assert.throws(()=>verifyIssueSnapshot(original,{...current,user:{id:124,login:'owner'}},today),/هوية/);
  assert.throws(()=>verifyIssueSnapshot(original,{...current,author_association:'MEMBER'},today),/صفة/);
  assert.throws(()=>verifyIssueSnapshot(original,{...current,title:'[نشر إعلان] آخر'},today),/عنوان/);
  for(const [i,v] of [[0,'offers.html (صفحة العروض فقط - الافتراضي)'],[1,'direct (نشر تلقائي مباشر بعد نجاح الفحوصات - الافتراضي)'],[2,'عنوان مختلف'],[3,'تفاصيل مختلفة']]) {
   const changed=[...f];changed[i]=v;assert.throws(()=>verifyIssueSnapshot(original,{...current,body:body(changed)},today),/تغير محتوى/);
  }
  const changed=[...f];changed[6]='data:image/webp;base64,'+Buffer.from('another image').toString('base64');assert.throws(()=>verifyIssueSnapshot(original,{...current,body:body(changed)},today),/تغير محتوى/);
  let converted=await image.prepareAndConvert(tmp,{kind:'inline',mime:'webp',value:Buffer.from('RIFFxxxxWEBPbroken').toString('base64')},path.join(tmp,'invalid-image'),path.join(tmp,'fallback.webp'));assert(converted.prepared.fallback&&converted.prepared.failed&&converted.imageInfo.width>0);
  converted=await image.prepareAndConvert(tmp,{kind:'url',value:'https://127.0.0.1/image.jpg'},path.join(tmp,'unsafe-image'),path.join(tmp,'unsafe-fallback.webp'));assert(converted.prepared.fallback&&converted.prepared.failed);
  let prepared=await image.prepare(tmp,null,path.join(tmp,'default'));assert(prepared.fallback&&!prepared.inboxFile);assert.equal(image.signature(fs.readFileSync(path.join(tmp,'default'))),'WEBP');
  fs.copyFileSync(path.join(tmp,'source-10x50.jpeg'),path.join(media,'inbox','one.jpg'));prepared=await image.prepare(tmp,null,path.join(tmp,'inbox'));assert(!prepared.fallback&&prepared.inboxFile.endsWith('one.jpg'));
  fs.copyFileSync(path.join(tmp,'source-10x50.jpeg'),path.join(media,'inbox','two.jpg'));assert.throws(()=>image.selectLocal(tmp,null),/أكثر من صورة/);assert(image.selectLocal(tmp,{kind:'local',value:'ext/media/inbox/one.jpg'}).inbox);assert.throws(()=>image.safeLocal(tmp,'../escape.jpg'));
  fs.symlinkSync(path.join(tmp,'source-10x50.jpeg'),path.join(media,'link.jpg'));assert.throws(()=>image.safeLocal(tmp,'ext/media/link.jpg'),/رمزية/);
  for(const ip of ['0.0.0.0','127.0.0.1','10.3.2.1','172.16.0.1','172.31.255.255','192.168.3.1','169.254.169.254','100.64.0.1','192.0.2.1','::1','fc00::1','fe80::1','::ffff:127.0.0.1','64:ff9b::7f00:1','2001:db8::1'])assert(!image.publicIp(ip),ip);
  assert(image.publicIp('8.8.8.8'));assert(image.publicIp('2001:4860:4860::8888'));assert(!image.publicIp('192.88.99.1'));assert(!image.publicIp('2001:20::1'));
  const https=require('https'),originalRequest=https.request;
  try {https.request=(u,opts,cb)=>{assert.equal(opts.agent,false);assert.equal(opts.servername,'example.com');opts.lookup('example.com',{all:false},(err,ip,family)=>{assert.ifError(err);assert.equal(ip,'8.8.8.8');assert.equal(family,4)});opts.lookup('example.com',{all:true},(err,ips)=>{assert.ifError(err);assert.deepStrictEqual(ips,[{address:'8.8.8.8',family:4}])});const req={setTimeout(){},on(){},end(){cb({statusCode:200,headers:{}})}};return req;};await image.pinnedRequest('https://example.com/a',{host:'example.com',address:'8.8.8.8',family:4},{});}finally{https.request=originalRequest;}
  const publicLookup=async()=>[{address:'8.8.8.8',family:4}];await assert.rejects(image.resolvePublic('https://evil.example/a',async()=>[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]),/غير عام/);
  for(const u of ['https://localhost/a','https://127.0.0.1/a','https://[::1]/a','https://10.0.0.1/a','https://metadata.internal/a'])await assert.rejects(image.resolvePublic(u,publicLookup));
  const png=fs.readFileSync(path.join(tmp,'source-1x1.png')),calls=[],signed='https://private-user-images.githubusercontent.com/a?X-Amz-Signature=test';
  const request=async(u,ip,headers)=>{calls.push([u,ip.address,headers.Authorization]);if(u===url&&!headers.Authorization)return {status:403,headers:{},body:Readable.from([])};if(u===url)return {status:302,headers:{location:signed},body:Readable.from([])};return {status:200,headers:{},body:Readable.from([png])};};
  await image.download(url,path.join(tmp,'download'),{token:'test-secret',lookup:publicLookup,request});assert.deepStrictEqual(calls,[[url,'8.8.8.8',undefined],[url,'8.8.8.8','Bearer test-secret'],[signed,'8.8.8.8',undefined]]);
  await assert.rejects(image.download('https://example.com/a',path.join(tmp,'redirect'),{lookup:publicLookup,request:async()=>({status:302,headers:{location:'https://127.0.0.1/private'},body:Readable.from([])})}),/داخلي|عام/);
  await assert.rejects(image.download('https://example.com/a',path.join(tmp,'large'),{lookup:publicLookup,request:async()=>({status:200,headers:{'content-length':String(image.MAX_BYTES+1)},body:Readable.from([png])})}),/20 MiB/);
  await assert.rejects(image.download('https://example.com/a',path.join(tmp,'bad'),{lookup:publicLookup,request:async()=>({status:200,headers:{},body:Readable.from([Buffer.from('<svg/>')])})}),/غير مدعوم/);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
 console.log('✅ الناشر: المرفقات والبيانات المضمنة وinbox والصورة الافتراضية وSSRF والتحويل الآمن والصلاحيات.');
})().catch(e=>{console.error(e);process.exitCode=1});
