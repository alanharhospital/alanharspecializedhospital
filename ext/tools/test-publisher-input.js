#!/usr/bin/env node
'use strict';
const assert=require('assert');
const {parse,imageUrl,validDate,authorized,AUTO,REVIEW}=require('./publisher-input');
const names=['صفحة النشر','طريقة اعتماد النشر','عنوان المنشور','وصف الصورة','تاريخ المناسبة','رفع الصورة','إرفاق الصورة البديل'];
const url='https://github.com/user-attachments/assets/11111111-2222-3333-4444-555555555555';
const base=['offers.html',AUTO,'جمعة مباركة','تهنئة يوم الجمعة','_No response_',`![image](${url})`,'_No response_'];
const body=fields=>names.map((n,i)=>`### ${n}\n\n${fields[i]}\n`).join('\n');
const today='2026-11-26';
let result=parse(body(base),today);
assert.deepStrictEqual(result.targetPages,['offers.html']);assert.equal(result.mode,AUTO);assert.equal(result.occasionDate,today);assert.equal(result.imageUrl,url);
const both=[...base]; both[0]='offers.html, index.html'; both[1]=REVIEW; both[4]='2026-12-31';both[5]='_No response_';both[6]=`![image](${url})`;
result=parse(body(both),today);assert.deepStrictEqual(result.targetPages,['offers.html','index.html']);assert.equal(result.mode,REVIEW);assert.equal(result.occasionDate,'2026-12-31');
assert(authorized('OWNER','admin'));assert(authorized('MEMBER','write'));assert(authorized('COLLABORATOR','maintain'));
for(const [a,p] of [['NONE','admin'],['MEMBER','read'],['OWNER','none'],['FIRST_TIME_CONTRIBUTOR','write']]) assert(!authorized(a,p));
assert(!validDate('2026-02-30')); assert(validDate('2024-02-29'));
assert(!imageUrl('http://github.com/user-attachments/assets/11111111-2222-3333-4444-555555555555'));
assert(!imageUrl('https://github.com.evil.example/user-attachments/assets/11111111-2222-3333-4444-555555555555'));
assert(!imageUrl('https://github.com@evil.example/user-attachments/assets/11111111-2222-3333-4444-555555555555'));
for(const [idx,value] of [[0,'index.html'],[1,'approve all'],[2,''],[3,'_No response_'],[4,'2026-02-30'],[5,'https://example.com/a.jpg']]) {const x=[...base];x[idx]=value;assert.throws(()=>parse(body(x),today));}
const duplicate=[...base]; duplicate[6]=`![duplicate](${url})`;assert.throws(()=>parse(body(duplicate),today));
assert.throws(()=>parse(body(base)+'\n### عنوان المنشور\n\nInjection\n',today));
console.log('✅ نموذج الناشر: الهدف الافتراضي والصفحتان، النمطان، التواريخ، المرفقات، والصلاحيات والمدخلات الضارة.');
