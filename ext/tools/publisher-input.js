'use strict';
// Untrusted issue content is parsed as data, never executed or used as shell input.
const LABELS = ['صفحة النشر','طريقة اعتماد النشر','عنوان المنشور','تفاصيل المنشور','وصف الصورة','تاريخ المناسبة','رفع الصورة','إرفاق الصورة البديل'];
const REQUIRED = LABELS.filter(x=>x!=='تفاصيل المنشور'); // Compatibility with issues created before details were added.
const AUTO = 'نشر تلقائي مباشر بعد نجاح الفحوصات (Auto-Publish to main)';
const REVIEW = 'إنشاء طلب سحب للمراجعة قبل النشر (Create Pull Request)';
const NO_RESPONSE = '_No response_';
function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s+'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === s;
}
function imageUrl(s) {
  let u; try { u = new URL(s); } catch (_) { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash) return false;
  if (u.hostname === 'github.com') return !u.search && (/^\/user-attachments\/assets\/[0-9a-f-]{36}$/i.test(u.pathname) || /^\/user-attachments\/files\/\d+\/[^/]+$/i.test(u.pathname) || /^\/[\w.-]+\/[\w.-]+\/assets\/\d+\/[\w.-]+$/i.test(u.pathname));
  return ['user-images.githubusercontent.com','private-user-images.githubusercontent.com','objects.githubusercontent.com','camo.githubusercontent.com'].includes(u.hostname);
}
function attachments(value) {
  if (!value || value===NO_RESPONSE) return {text:'',urls:[]};
  if (/\buploading\b|جار(?:ٍ|ي)?\s*الرفع/i.test(value)) throw Error('لم يكتمل رفع المرفق بعد؛ انتظر حتى يختفي Uploading ويكتمل شريط الرفع، ثم أرسل تذكرة جديدة');
  const urls=[];
  const add = raw => {const url=raw.replace(/&amp;/gi,'&');if(!imageUrl(url))throw Error('رابط المرفق ليس من نطاقات GitHub المسموحة');urls.push(url);};
  // Extract only a quoted src from an img element; all other HTML is rejected below.
  let text=value.replace(/<img\b[^>]*>/gi, tag=>{const src=/\bsrc\s*=\s*(["'])([^"']+)\1/i.exec(tag);if(!src)throw Error('وسم الصورة بلا رابط صالح');add(src[2]);return ' ';});
  text=text.replace(/!?\[[^\]\r\n]*\]\((https:\/\/[^\s)]+)\)/g,(_,u)=>{add(u);return ' ';});
  text=text.replace(/https:\/\/[^\s<>"']+/g,u=>{add(u);return ' ';});
  if (/<[^>]*>|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) throw Error('النص أو HTML في المرفق غير صالح');
  return {text:text.replace(/\s+/g,' ').trim(),urls};
}
function parse(body, todayYemen) {
  if (typeof body !== 'string' || body.length > 20000) throw Error('نموذج غير صالح أو طويل جدًا');
  const sections = {};
  const re = /^### ([^\r\n]+)\r?\n([\s\S]*?)(?=^### |$(?![\s\S]))/gm;
  let m;
  while ((m = re.exec(body))) {
    if (!LABELS.includes(m[1]) || Object.hasOwn(sections,m[1])) throw Error('حقول النموذج غير معروفة أو مكررة');
    sections[m[1]] = m[2].trim();
  }
  if (REQUIRED.some(label=>!Object.hasOwn(sections,label))) throw Error('حقول النموذج ناقصة');
  const oneLine = (label,max) => {
    const x = sections[label];
    if (!x || x === NO_RESPONSE || x.length > max || /[\r\n\x00-\x1f\x7f<>]/.test(x)) throw Error('حقل غير صالح: '+label);
    return x;
  };
  const selection = oneLine('صفحة النشر',40);
  if (!['offers.html','offers.html, index.html'].includes(selection)) throw Error('صفحة النشر غير مسموحة');
  const mode = oneLine('طريقة اعتماد النشر',120);
  if (![AUTO,REVIEW].includes(mode)) throw Error('طريقة النشر غير صالحة');
  const title=oneLine('عنوان المنشور',160);
  const parts=['تفاصيل المنشور','وصف الصورة','رفع الصورة','إرفاق الصورة البديل'].map(label=>attachments(sections[label]));
  const urls=parts.flatMap(p=>p.urls);
  if (urls.length!==1) throw Error('أرفق صورة واحدة فقط في تفاصيل المنشور أو أحد حقلي الصورة');
  const content=parts[0].text,description=parts[1].text || content.slice(0,500) || title;
  if(content.length>2000 || description.length>500) throw Error('تفاصيل المنشور أو وصف الصورة أطول من الحد المسموح');
  if(parts[2].text || parts[3].text) throw Error('حقل الصورة يقبل المرفق فقط؛ اكتب التفاصيل في حقل المنشور');
  const rawDate=sections['تاريخ المناسبة'];
  const occasionDate = !rawDate || rawDate===NO_RESPONSE ? todayYemen : rawDate;
  if (!validDate(occasionDate)) throw Error('تاريخ المناسبة غير صالح');
  return {targetPages:selection === 'offers.html' ? ['offers.html'] : ['offers.html','index.html'],mode,title,description,content,occasionDate,imageUrl:urls[0]};
}
function authorized(association, permission) {
  return ['OWNER','MEMBER','COLLABORATOR'].includes(association) && ['admin','maintain','write'].includes(permission);
}
module.exports = {parse, imageUrl, attachments, validDate, authorized, AUTO, REVIEW};
