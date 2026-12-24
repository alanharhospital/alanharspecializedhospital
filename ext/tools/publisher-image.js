'use strict';
const fs=require('fs'),path=require('path'),dns=require('dns').promises,net=require('net'),https=require('https');
const {execFileSync}=require('child_process');
const {Address4,Address6}=require('ip-address');
const {imageUrl}=require('./publisher-input');
const MAX_BYTES=20*1024*1024;
const LIMITS=['-limit','memory','256MiB','-limit','map','512MiB','-limit','disk','1GiB'];
function signature(b) {
 if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'JPEG';
 if(b.length>=8&&b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return 'PNG';
 if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'WEBP';
 if(b.length>=6&&/^GIF8[79]a$/.test(b.toString('ascii',0,6)))return 'GIF';
 if(b.length>=2&&b.toString('ascii',0,2)==='BM')return 'BMP';
 if(b.length>=4&&(b.subarray(0,4).equals(Buffer.from([0x49,0x49,0x2a,0]))||b.subarray(0,4).equals(Buffer.from([0x4d,0x4d,0,0x2a]))))return 'TIFF';
 if(b.length>=12&&b.toString('ascii',4,8)==='ftyp'&&/^(avif|avis|heic|heix|hevc|hevx|mif1|msf1)$/.test(b.toString('ascii',8,12)))return 'ISO-image';
 return null;
}
function publicIp(ip){
 try {const family=net.isIP(ip);if(family===4){const a=new Address4(ip);return a.isGlobal()&&!['192.0.0.0/24','192.88.99.0/24'].some(net=>a.isInSubnet(new Address4(net)));}if(family===6){const a=new Address6(ip);return !a.is4()&&a.isGlobal()&&!a.isInSubnet(new Address6('2001::/23'));}return false;}catch(_){return false;}
}
async function resolvePublic(url,lookup=dns.lookup){
 if(!imageUrl(url))throw Error('رابط الصورة يجب أن يكون HTTPS عامًا وآمنًا');
 const u=new URL(url),host=u.hostname.replace(/^\[|\]$/g,'');
 if(/(?:^|\.)(localhost|local|internal|home|lan)$/i.test(host))throw Error('العنوان الداخلي غير مسموح');
 let records;
 try{records=net.isIP(host)?[{address:host,family:net.isIP(host)}]:await lookup(host,{all:true,verbatim:true});}catch(_){throw Error('تعذر التحقق من عنوان الصورة');}
 if(!Array.isArray(records)||!records.length||records.some(r=>!publicIp(r.address)||net.isIP(r.address)!==r.family))throw Error('عنوان الصورة داخلي أو غير عام');
 return {host,address:records[0].address,family:records[0].family};
}
function pinnedRequest(url,ip,headers){
 return new Promise((resolve,reject)=>{
  const u=new URL(url);const req=https.request(u,{method:'GET',agent:false,servername:ip.host,headers,lookup:(_host,options,cb)=>options&&options.all?cb(null,[{address:ip.address,family:ip.family}]):cb(null,ip.address,ip.family)},res=>resolve({status:res.statusCode,headers:res.headers,body:res}));
  req.setTimeout(30000,()=>req.destroy(Error('انتهت مهلة تحميل الصورة')));req.on('error',reject);req.end();
 });
}
async function download(start,dest,{token='',lookup=dns.lookup,request=pinnedRequest}={}){
 let url=start;
 for(let i=0;i<6;i++){
  const ip=await resolvePublic(url,lookup),origin=new URL(url).hostname;
  const headers={'User-Agent':'hospital-ad-publisher','Accept-Encoding':'identity'};
  let r=await request(url,ip,headers);
  if((r.status===401||r.status===403)&&origin==='github.com'&&token){r.body?.destroy?.();r=await request(url,ip,{...headers,Authorization:`Bearer ${token}`});}
  if([301,302,303,307,308].includes(r.status)){const loc=r.headers.location;r.body?.destroy?.();if(!loc)throw Error('تحويل صورة بلا عنوان');url=new URL(loc,url).href;continue;}
  if(r.status<200||r.status>=300||!r.body)throw Error('تعذر تحميل مرفق الصورة');
  if(Number(r.headers['content-length']||0)>MAX_BYTES){r.body.destroy?.();throw Error('الصورة أكبر من 20 MiB');}
  const chunks=[];let total=0;for await(const chunk of r.body){total+=chunk.length;if(total>MAX_BYTES){r.body.destroy?.();throw Error('الصورة أكبر من 20 MiB');}chunks.push(chunk);}
  const b=Buffer.concat(chunks);if(!signature(b))throw Error('تنسيق الصورة غير مدعوم أو محتواها غير صالح');fs.writeFileSync(dest,b,{flag:'wx'});return signature(b);
 }
 throw Error('تحويلات الصورة كثيرة');
}
function safeLocal(root,relative){
 if(typeof relative!=='string'||!relative||relative.startsWith('/')||relative.includes('\\'))throw Error('مسار الصورة المحلي غير صالح');
 const parts=relative.split('/');if(parts.some(x=>!x||x==='.'||x==='..'||x.startsWith('.'))||! /\.(?:jpe?g|png|webp|gif|bmp|tiff?)$/i.test(relative))throw Error('مسار الصورة المحلي غير صالح');
 let file=path.resolve(root);for(const part of parts){file=path.join(file,part);const st=fs.lstatSync(file);if(st.isSymbolicLink())throw Error('الروابط الرمزية غير مسموحة');}
 if(!fs.statSync(file).isFile())throw Error('الصورة المحلية ليست ملفًا');return file;
}
function selectLocal(root,source){
 if(source?.kind==='local'){const file=safeLocal(root,source.value);return {file,inbox:source.value.startsWith('ext/media/inbox/')};}
 if(source)return null;
 const dir=path.join(root,'ext/media/inbox');if(!fs.existsSync(dir))return null;
 const files=fs.readdirSync(dir).filter(x=>!x.startsWith('.')&&/\.(?:jpe?g|png|webp|gif|bmp|tiff?)$/i.test(x));
 if(files.length>1)throw Error('يوجد أكثر من صورة في inbox؛ حدد صورة واحدة');
 return files.length?{file:safeLocal(root,'ext/media/inbox/'+files[0]),inbox:true}:null;
}
async function prepare(root,source,dest,{token='',lookup,request,forceDefault=false}={}){
 let local=forceDefault?null:selectLocal(root,source),fallback=false;
 if(source?.kind==='url')await download(source.value,dest,{token,...(lookup?{lookup}:{}),...(request?{request}:{})});
 else if(source?.kind==='inline'){
  const data=Buffer.from(source.value,'base64'),actual=signature(data),expected={jpeg:'JPEG',png:'PNG',gif:'GIF',webp:'WEBP'}[source.mime];if(actual!==expected)throw Error('نوع الصورة المضمنة لا يطابق توقيعها');fs.writeFileSync(dest,data,{flag:'wx'});
 }else {
  if(!local){local={file:safeLocal(root,'ext/media/above-700-q68-v1.webp'),inbox:false};fallback=true;}
  const stat=fs.statSync(local.file);if(stat.size>MAX_BYTES)throw Error('الصورة أكبر من 20 MiB');const b=fs.readFileSync(local.file);if(!signature(b))throw Error('تنسيق الصورة غير مدعوم');fs.writeFileSync(dest,b,{flag:'wx'});
 }
 return {fallback,inboxFile:local?.inbox?local.file:null};
}
function run(bin,args){return execFileSync(bin,args,{encoding:'utf8',timeout:120000,stdio:['ignore','pipe','pipe'],maxBuffer:1024*1024});}
function info(file){const raw=run('identify',[...LIMITS,'-ping','-format','%m %w %h',file+'[0]']).trim();const m=/^([A-Z0-9]+) (\d+) (\d+)$/.exec(raw);if(!m||Number(m[2])<1||Number(m[3])<1)throw Error('تعذر قراءة أبعاد الصورة');return {format:m[1],width:Number(m[2]),height:Number(m[3])};}
function convert(src,dst){const source=info(src);if(!['JPEG','PNG','WEBP','GIF','BMP','TIFF','HEIC','AVIF'].includes(source.format))throw Error('تنسيق الصورة غير مدعوم');run('convert',[...LIMITS,src+'[0]','-auto-orient','-resize','1600x1600>','-strip','-quality','88',dst]);const output=info(dst),orientation=output.width===output.height?'square':output.width>output.height?'landscape':'portrait';if(output.format!=='WEBP')throw Error('تعذر تحويل الصورة إلى WebP');return {sourceFormat:source.format,width:output.width,height:output.height,orientation};}
async function prepareAndConvert(root,source,input,output,{useDefault=false,token='',lookup,request}={}){
 let prepared;
 try {
  prepared=await prepare(root,useDefault?null:source,input,{token,lookup,request,forceDefault:useDefault});
  return {prepared,imageInfo:convert(input,output)};
 } catch (e) {
  if(prepared?.fallback)throw e;
  fs.rmSync(input,{force:true});fs.rmSync(output,{force:true});
  prepared=await prepare(root,null,input,{forceDefault:true});
  return {prepared:{...prepared,failed:true},imageInfo:convert(input,output)};
 }
}
module.exports={MAX_BYTES,signature,publicIp,resolvePublic,pinnedRequest,download,safeLocal,selectLocal,prepare,convert,prepareAndConvert};
