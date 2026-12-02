#!/usr/bin/env node
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),{execFileSync}=require('child_process');
const {parse,imageUrl,validDate,authorized,AUTO,REVIEW}=require('./publisher-input');
const image=require('./publisher-image');
const names=['صفحة النشر','طريقة اعتماد النشر','عنوان المنشور','تفاصيل المنشور','وصف الصورة','تاريخ المناسبة','رفع الصورة','إرفاق الصورة البديل'];
const url='https://github.com/user-attachments/assets/11111111-2222-3333-4444-555555555555';
const base=['offers.html',AUTO,'جمعة مباركة','_No response_','تهنئة يوم الجمعة','_No response_',`![image](${url})`,'_No response_'];
const body=fields=>names.map((n,i)=>`### ${n}\n\n${fields[i]}\n`).join('\n');const today='2026-11-26';
(async()=>{
 let result=parse(body(base),today);assert.deepStrictEqual(result.targetPages,['offers.html']);assert.equal(result.mode,AUTO);assert.equal(result.occasionDate,today);assert.equal(result.imageUrl,url);
 const both=[...base];both[0]='offers.html, index.html';both[1]=REVIEW;both[5]='2026-12-31';both[6]='_No response_';both[7]=`![image](${url})`;
 result=parse(body(both),today);assert.deepStrictEqual(result.targetPages,['offers.html','index.html']);assert.equal(result.mode,REVIEW);assert.equal(result.occasionDate,'2026-12-31');
 const variants=[`<img width="800" height="400" alt="صورة" src="${url}" />`,`![image](${url})`,`[attachment](${url})`,url];
 for(const attachment of variants){const x=[...base];x[3]='نص المنشور '+attachment;x[4]='_No response_';x[6]='_No response_';const ad=parse(body(x),today);assert.equal(ad.imageUrl,url);assert.equal(ad.content,'نص المنشور');assert.equal(ad.description,'نص المنشور');}
 const titleOnly=[...base];titleOnly[4]='_No response_';assert.equal(parse(body(titleOnly),today).description,'جمعة مباركة');
 const legacy=body(base).replace(/### تفاصيل المنشور\n\n_No response_\n\n/,'');assert.equal(parse(legacy,today).imageUrl,url);
 const links=['https://github.com/user-attachments/files/12345/photo.png','https://github.com/user/repo/assets/123/abcdef-a1','https://user-images.githubusercontent.com/123/test.png','https://private-user-images.githubusercontent.com/123/a.png?sig=1','https://objects.githubusercontent.com/123/a.png?X-Amz-Signature=1','https://camo.githubusercontent.com/123/a.png'];for(const u of links)assert(imageUrl(u),u);
 const html=[...base];html[6]=`<img src="https://objects.githubusercontent.com/a?x=1&amp;y=2" alt="test">`;assert.equal(parse(body(html),today).imageUrl,'https://objects.githubusercontent.com/a?x=1&y=2');
 assert(authorized('OWNER','admin'));assert(authorized('MEMBER','write'));assert(authorized('COLLABORATOR','maintain'));for(const [a,p] of [['NONE','admin'],['MEMBER','read'],['OWNER','none']])assert(!authorized(a,p));
 assert(!validDate('2026-02-30'));assert(validDate('2024-02-29'));
 for(const u of ['http://github.com/user-attachments/assets/11111111-2222-3333-4444-555555555555','https://github.com.evil.example/user-attachments/assets/11111111-2222-3333-4444-555555555555','https://github.com@evil.example/a','https://evil.githubusercontent.com/a','https://github.com/admin/secret','https://objects.githubusercontent.com.evil.test/a'])assert(!imageUrl(u),u);
 for(const [idx,value] of [[0,'index.html'],[1,'approve all'],[2,''],[5,'2026-02-30'],[6,'https://example.com/a.jpg'],[6,'<script>alert(1)</script>'],[3,'<b>bad</b>']]){let x=[...base];x[idx]=value;assert.throws(()=>parse(body(x),today));}
 const duplicate=[...base];duplicate[7]=`![duplicate](${url})`;assert.throws(()=>parse(body(duplicate),today));assert.throws(()=>parse(body(base)+'\n### عنوان المنشور\n\nInjection\n',today));
 const uploading=[...base];uploading[6]='Uploading photo.png…';assert.throws(()=>parse(body(uploading),today),/انتظر.*تذكرة جديدة/);
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hospital-publisher-test-'));
 try {
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  const calls=[];const dest=path.join(tmp,'download');const signed='https://private-user-images.githubusercontent.com/a?X-Amz-Signature=test';
  await image.download(url,dest,{token:'test-secret',fetchImpl:async(u,o)=>{calls.push([u,o.headers.Authorization]);if(u===url && !o.headers.Authorization)return new Response('',{status:403});if(u===url)return new Response(null,{status:302,headers:{location:signed}});return new Response(png,{status:200})}});
  assert.deepStrictEqual(calls,[[url,undefined],[url,'Bearer test-secret'],[signed,undefined]]);
  await assert.rejects(image.download(url,path.join(tmp,'evil'),{token:'secret',fetchImpl:async()=>new Response(null,{status:302,headers:{location:'https://evil.example/img'}})}),/غير مسموح/);
  await assert.rejects(image.download(url,path.join(tmp,'large'),{fetchImpl:async()=>new Response(png,{headers:{'content-length':String(image.MAX_BYTES+1)}})}),/20 MiB/);
  await assert.rejects(image.download(url,path.join(tmp,'large-stream'),{fetchImpl:async()=>new Response(new Uint8Array(image.MAX_BYTES+1))}),/20 MiB/);
  await assert.rejects(image.download(url,path.join(tmp,'bad'),{fetchImpl:async()=>new Response('<svg/>')}),/غير مدعوم/);
  for(const [size,expected,fmt] of [['1x1','square','PNG'],['10x50','portrait','JPEG'],['50x10','landscape','GIF'],['5100x5100','square','PNG']]){
    const source=path.join(tmp,'source-'+size+'.'+fmt.toLowerCase()),out=path.join(tmp,'out-'+size+'.webp');execFileSync('convert',['-size',size,'xc:white',source],{timeout:120000});const meta=image.convert(source,out);assert.equal(meta.orientation,expected);assert.equal(meta.sourceFormat,fmt);assert(meta.width<=1600&&meta.height<=1600);assert.equal(image.signature(fs.readFileSync(out)),'WEBP');
  }
 } finally {fs.rmSync(tmp,{recursive:true,force:true});}
 console.log('✅ الناشر: صيغ المرفقات والتفاصيل وalt تلقائي، رفع غير مكتمل، redirects بلا تسريب توكن، حدود 20 MiB، وأبعاد صغيرة وكبيرة.');
})().catch(e=>{console.error(e);process.exitCode=1});
