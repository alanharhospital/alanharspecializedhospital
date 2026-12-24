'use strict';
// All issue and dispatch input is untrusted. Never execute or interpolate into a shell.
const LABELS=['صفحة النشر','طريقة اعتماد النشر','عنوان المنشور','تفاصيل المنشور','وصف الصورة','تاريخ المناسبة','صورة المنشور','رفع الصورة','إرفاق الصورة البديل'];
const AUTO='نشر تلقائي مباشر بعد نجاح الفحوصات (Auto-Publish to main)';
const REVIEW='إنشاء طلب سحب للمراجعة قبل النشر (Create Pull Request)';
const NO_RESPONSE='_No response_';
const MAX_INLINE=56000;
const PAGE_OPTIONS={'offers.html (صفحة العروض فقط - الافتراضي)':'offers.html','offers.html, index.html (صفحة العروض والرئيسية معاً)':'offers.html, index.html'};
const MODE_OPTIONS={'direct (نشر تلقائي مباشر بعد نجاح الفحوصات - الافتراضي)':AUTO,'pr (طلب مراجعة عبر Pull Request)':REVIEW};
function removeComments(s){return (s||'').replace(/<!--[\s\S]*?-->/g,' ');}
function uncode(s){return (s||'').replace(/^```(?:text)?\s*\r?\n([\s\S]*?)\r?\n```\s*$/,'$1');}
function validDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s;}
function imageUrl(s){let u;try{u=new URL(s)}catch(_){return false}return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&!/^(localhost|.*\.localhost)$/i.test(u.hostname);}
function attachmentField(value,allowFilename=false){
 if(!value||value===NO_RESPONSE)return {text:'',sources:[]};
 if(/\buploading\b|جار(?:ٍ|ي)?\s*الرفع/i.test(value))throw Error('لم يكتمل رفع المرفق بعد؛ انتظر حتى يختفي Uploading ويكتمل شريط الرفع، ثم أرسل تذكرة جديدة');
 const sources=[];
 const addUrl=raw=>{const url=raw.replace(/&amp;/gi,'&');if(!imageUrl(url))throw Error('رابط الصورة يجب أن يكون HTTPS عامًا وآمنًا');sources.push({kind:'url',value:url});};
 let text=value.replace(/data:image\/(webp|jpeg|png|gif);base64,\s*([A-Za-z0-9+/=\s]+)/gi,(_,type,raw)=>{
  const encoded=raw.replace(/\s/g,'');if(encoded.length>MAX_INLINE||!encoded||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))throw Error('كود الصورة غير صالح أو أطول من الحد المسموح');
  const bytes=Buffer.from(encoded,'base64');if(bytes.toString('base64')!==encoded)throw Error('ترميز الصورة غير صالح');sources.push({kind:'inline',mime:type.toLowerCase(),value:encoded});return ' ';
 });
 text=text.replace(/<img\b[^>]*>/gi,tag=>{const src=/\bsrc\s*=\s*(["'])([^"']+)\1/i.exec(tag);if(!src)throw Error('وسم الصورة بلا رابط صالح');addUrl(src[2]);return ' ';});
 text=text.replace(/!?\[[^\]\r\n]*\]\((https:\/\/[^\s)]+)\)/g,(_,u)=>{addUrl(u);return ' ';});
 text=text.replace(/https:\/\/[^\s<>"']+/g,u=>{addUrl(u);return ' ';});
 text=text.replace(/(?:^|\s)\/?([A-Za-z0-9_-][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9_.-]+)+\.(?:jpe?g|png|webp|gif|bmp|tiff?))(?=\s|$)/gi,(_,file)=>{sources.push({kind:'local',value:file});return ' ';});
 text=text.replace(/\s+/g,' ').trim();
 if(allowFilename && /^[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:jpe?g|png|webp|gif|bmp|tiff?)$/i.test(text)){sources.push({kind:'local',value:'ext/media/inbox/'+text});text='';}
 if(/<[^>]*>|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text))throw Error('النص أو HTML في المرفق غير صالح');
 return {text,sources};
}
function build(fields,todayYemen){
 const selection=PAGE_OPTIONS[fields.selection]||fields.selection,mode=MODE_OPTIONS[fields.mode]||fields.mode,title=(fields.title||'').trim();
 if(!['offers.html','offers.html, index.html'].includes(selection))throw Error('صفحة النشر غير مسموحة');
 if(![AUTO,REVIEW].includes(mode))throw Error('طريقة النشر غير صالحة');
 if(!title||title.length>160||/[\r\n\x00-\x1f\x7f<>]/.test(title))throw Error('عنوان المنشور غير صالح');
 const failedMarker=fields.images.some(x=>/<!--\s*Failed to upload\b[\s\S]*?-->/i.test(x||''))||/<!--\s*Failed to upload\b[\s\S]*?-->/i.test(fields.details||'');
 let imageFailed=failedMarker;
 const clean=x=>removeComments(x);
 const parts=[attachmentField(clean(fields.details)),attachmentField(clean(fields.description)),...fields.images.map(x=>{try{return attachmentField(clean(x),true)}catch(_){imageFailed=true;return {text:'',sources:[]}}})];
 const sources=parts.flatMap(p=>p.sources);if(sources.length>1)throw Error('أرفق صورة واحدة فقط في تفاصيل المنشور أو حقل الصورة');
 if(parts.slice(2).some(p=>p.text)){imageFailed=true;for(const p of parts.slice(2))p.text='';}
 if(imageFailed && sources.length===0)fields.useDefault=true;
 const content=parts[0].text,description=parts[1].text||content.slice(0,500)||title;
 if(content.length>2000||description.length>500)throw Error('تفاصيل المنشور أو وصف الصورة أطول من الحد المسموح');
 if(parts.slice(2).some(p=>p.text))throw Error('حقل الصورة يقبل صورة واحدة أو رابطها أو مسارها فقط');
 const rawDate=fields.date,occasionDate=!rawDate||rawDate===NO_RESPONSE?todayYemen:rawDate;if(!validDate(occasionDate))throw Error('تاريخ المناسبة غير صالح');
 const source=sources[0]||null;
 return {targetPages:selection==='offers.html'?['offers.html']:['offers.html','index.html'],mode,title,description,content,occasionDate,source,useDefault:!!fields.useDefault&&!source,imageFailed,imageUrl:source&&source.kind==='url'?source.value:undefined};
}
function normalizeText(value){return typeof value==='string'?value.replace(/\r\n?/g,'\n').trim():'';}
function parse(body,todayYemen){
 if(typeof body!=='string'||body.length>65536)throw Error('نموذج غير صالح أو طويل جدًا');
 body=normalizeText(body);
 const sections={},re=/^### ([^\r\n]+)\r?\n([\s\S]*?)(?=^### |$(?![\s\S]))/gm;let m;
 while((m=re.exec(body))){if(!LABELS.includes(m[1])||Object.hasOwn(sections,m[1]))throw Error('حقول النموذج غير معروفة أو مكررة');sections[m[1]]=m[2].trim();}
 for(const label of ['صفحة النشر','طريقة اعتماد النشر','عنوان المنشور'])if(!Object.hasOwn(sections,label))throw Error('حقول النموذج ناقصة');
 const newForm=Object.hasOwn(MODE_OPTIONS,sections['طريقة اعتماد النشر']);
 return build({selection:sections['صفحة النشر'],mode:sections['طريقة اعتماد النشر'],title:sections['عنوان المنشور'],details:uncode(sections['تفاصيل المنشور']),description:sections['وصف الصورة'],date:sections['تاريخ المناسبة'],images:[sections['صورة المنشور'],sections['رفع الصورة'],sections['إرفاق الصورة البديل']],useDefault:newForm},todayYemen);
}
function parseDispatch(inputs,todayYemen){
 if(!inputs||typeof inputs!=='object')throw Error('مدخلات Actions غير صالحة');
 return build({selection:inputs.pages,mode:inputs.mode,title:inputs.title,details:inputs.details,description:inputs.description,date:inputs.occasion_date,images:[inputs.image]},todayYemen);
}
function authorized(association,permission){return ['OWNER','MEMBER','COLLABORATOR'].includes(association)&&['admin','maintain','write'].includes(permission);}
function authorizedReopener(sender,permission){return !!sender&&Number.isSafeInteger(sender.id)&&sender.id>0&&/^[-A-Za-z0-9]+$/.test(sender.login||'')&&permission?.user?.id===sender.id&&['admin','maintain','write'].includes(permission.permission);}
function verifyIssueSnapshot(original,current,todayYemen){
 if(current?.state!=='open')throw Error('التذكرة مغلقة؛ أعد فتحها لتشغيل النشر واتركها مفتوحة حتى انتهاء الفحص');
 const id=original?.user?.id;
 if(!Number.isSafeInteger(id)||id<=0||current?.user?.id!==id||!current.user.login)throw Error('هوية صاحب التذكرة غير متطابقة');
 if(!['OWNER','MEMBER','COLLABORATOR'].includes(original.author_association)||current.author_association!==original.author_association)throw Error('صفة صاحب التذكرة غير مطابقة أو غير مخوّلة');
 if(normalizeText(original.title)!==normalizeText(current.title))throw Error('تغير عنوان التذكرة أثناء الفحص؛ أعد فتحها بعد مراجعتها');
 const expected=parse(normalizeText(original.body),todayYemen), actual=parse(normalizeText(current.body),todayYemen);
 // Compare every semantic publishing field, including the canonicalized image bytes and mode.
 if(JSON.stringify(expected)!==JSON.stringify(actual))throw Error('تغير محتوى طلب النشر أثناء الفحص؛ أعد فتح التذكرة بعد مراجعتها');
 return expected;
}
module.exports={parse,parseDispatch,imageUrl,attachmentField,validDate,authorized,authorizedReopener,normalizeText,verifyIssueSnapshot,AUTO,REVIEW,MAX_INLINE};
