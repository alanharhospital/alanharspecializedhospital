'use strict';
const fs=require('fs');
const {execFileSync}=require('child_process');
const {imageUrl}=require('./publisher-input');
const MAX_BYTES=20*1024*1024;
const LIMITS=['-limit','memory','256MiB','-limit','map','512MiB','-limit','disk','1GiB'];
function signature(b) {
  if(b.length>=3 && b[0]===255&&b[1]===216&&b[2]===255) return 'JPEG';
  if(b.length>=8 && b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) return 'PNG';
  if(b.length>=12 && b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP') return 'WEBP';
  if(b.length>=6 && /^GIF8[79]a$/.test(b.toString('ascii',0,6))) return 'GIF';
  if(b.length>=2 && b.toString('ascii',0,2)==='BM') return 'BMP';
  if(b.length>=4 && (b.subarray(0,4).equals(Buffer.from([0x49,0x49,0x2a,0]))||b.subarray(0,4).equals(Buffer.from([0x4d,0x4d,0,0x2a])))) return 'TIFF';
  if(b.length>=12 && b.toString('ascii',4,8)==='ftyp' && /^(avif|avis|heic|heix|hevc|hevx|mif1|msf1)$/.test(b.toString('ascii',8,12))) return 'ISO-image';
  return null; // Do not feed untrusted SVG, PDF, scripts or network-capable delegates to ImageMagick.
}
async function download(start,dest,{token='',fetchImpl=fetch}={}) {
  let url=start;
  for(let i=0;i<6;i++) {
    if(!imageUrl(url)) throw Error('رابط الصورة أو التحويل غير مسموح');
    const origin=new URL(url).hostname;
    const options={redirect:'manual',signal:AbortSignal.timeout(30000),headers:{'User-Agent':'hospital-ad-publisher'}};
    let r=await fetchImpl(url,options);
    // Only retry authentication on github.com itself, never on githubusercontent redirects.
    if((r.status===401||r.status===403) && origin==='github.com' && token) r=await fetchImpl(url,{...options,headers:{...options.headers,Authorization:`Bearer ${token}`}});
    if([301,302,303,307,308].includes(r.status)) {const loc=r.headers.get('location');if(!loc)throw Error('تحويل صورة بلا عنوان');url=new URL(loc,url).href;continue;}
    if(!r.ok || !r.body) throw Error('تعذر تحميل مرفق الصورة من GitHub');
    if(Number(r.headers.get('content-length')||0)>MAX_BYTES) throw Error('الصورة أكبر من 20 MiB');
    const chunks=[];let total=0;
    for await(const chunk of r.body) {total+=chunk.length;if(total>MAX_BYTES)throw Error('الصورة أكبر من 20 MiB');chunks.push(chunk);}
    const b=Buffer.concat(chunks),type=signature(b);if(!type)throw Error('تنسيق الصورة غير مدعوم أو محتواها غير صالح');
    fs.writeFileSync(dest,b,{flag:'wx'});return type;
  }
  throw Error('تحويلات الصورة كثيرة');
}
function run(bin,args) {return execFileSync(bin,args,{encoding:'utf8',timeout:120000,stdio:['ignore','pipe','pipe'],maxBuffer:1024*1024});}
function info(file) {
  const raw=run('identify',[...LIMITS,'-ping','-format','%m %w %h',file+'[0]']).trim();
  const m=/^([A-Z0-9]+) (\d+) (\d+)$/.exec(raw);
  if(!m || Number(m[2])<1 || Number(m[3])<1) throw Error('تعذر قراءة أبعاد الصورة');
  return {format:m[1],width:Number(m[2]),height:Number(m[3])};
}
function convert(src,dst) {
  const source=info(src);
  // Restrict ImageMagick coders even when a polyglot file has an allowed magic prefix.
  if(!['JPEG','PNG','WEBP','GIF','BMP','TIFF','HEIC','AVIF'].includes(source.format)) throw Error('تنسيق الصورة غير مدعوم');
  run('convert',[...LIMITS,src+'[0]','-auto-orient','-resize','1600x1600>','-strip','-quality','88',dst]);
  const output=info(dst),orientation=output.width===output.height?'square':output.width>output.height?'landscape':'portrait';
  if(output.format!=='WEBP') throw Error('تعذر تحويل الصورة إلى WebP');
  return {sourceFormat:source.format,width:output.width,height:output.height,orientation};
}
module.exports={MAX_BYTES,signature,download,convert};
