'use strict';
const assert=require('assert'),path=require('path'),{spawnSync}=require('child_process');
const root=path.resolve(__dirname,'../..');
function run(from,to) {
 const source=`const fs=require('fs'),path=require('path');const read=fs.readFileSync;fs.readFileSync=function(f,...a){let v=read.call(this,f,...a);if(typeof f==='string'&&path.resolve(f)===path.resolve('offers.html')&&typeof v==='string'){const old=${JSON.stringify(from)},next=${JSON.stringify(to)};if(old){if(!v.includes(old))throw Error('fixture missing');v=v.replace(old,next)}}return v};for(const k of ['writeFileSync','mkdirSync','appendFileSync','unlinkSync','rmSync'])fs[k]=()=>{throw Error('writes forbidden')};require('./ext/tools/content-guard.js');`;
 return spawnSync(process.execPath,['-e',source],{cwd:root,encoding:'utf8'});
}
let result=run('','');assert.equal(result.status,0,result.stdout+result.stderr);assert(/TOTAL\/الإجمالي\s*\|\s*4900\s*\|\s*2089\b/.test(result.stdout));
result=run('من 20 أكتوبر إلى 30 ديسمبر 2026','من 20 نوفمبر إلى 30 ديسمبر 2026');assert.equal(result.status,1,'unrelated October loss must fail');assert(result.stdout.includes('«أكتوبر»'));
result=run('وذلك حتى نهاية عام 2026.</p>','وذلك حتى نهاية سنة 2026.</p>');assert.equal(result.status,1,'altered approved answer must not unlock exception');assert(result.stdout.includes('«خلال»'));
console.log('✅ حارس التصحيح: الاستبدال المحدد فقط مقبول، وفقدان كلمة أخرى أو تغيير الإجابة يفشل.');
