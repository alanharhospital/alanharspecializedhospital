'use strict';
// Parse untrusted issue data as data only. Never execute it or use it as a shell command.
const LABELS = ['صفحة النشر','طريقة اعتماد النشر','عنوان المنشور','وصف الصورة','تاريخ المناسبة','رفع الصورة','إرفاق الصورة البديل'];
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
  if (u.hostname === 'github.com') return /^\/user-attachments\/assets\/[0-9a-f-]{36}$/i.test(u.pathname) && !u.search;
  return ['user-images.githubusercontent.com','private-user-images.githubusercontent.com','objects.githubusercontent.com'].includes(u.hostname);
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
  if (Object.keys(sections).length !== LABELS.length) throw Error('حقول النموذج ناقصة');
  const oneLine = (label,max) => {
    const x = sections[label];
    if (!x || x === NO_RESPONSE || x.length > max || /[\r\n\x00-\x1f\x7f]/.test(x)) throw Error('حقل غير صالح: '+label);
    return x;
  };
  const selection = oneLine('صفحة النشر',40);
  if (!['offers.html','offers.html, index.html'].includes(selection)) throw Error('صفحة النشر غير مسموحة');
  const mode = oneLine('طريقة اعتماد النشر',120);
  if (![AUTO,REVIEW].includes(mode)) throw Error('طريقة النشر غير صالحة');
  const title=oneLine('عنوان المنشور',160), description=oneLine('وصف الصورة',500);
  const rawDate=sections['تاريخ المناسبة'];
  const occasionDate = !rawDate || rawDate===NO_RESPONSE ? todayYemen : rawDate;
  if (!validDate(occasionDate)) throw Error('تاريخ المناسبة غير صالح');
  const attachmentFields = [sections['رفع الصورة'], sections['إرفاق الصورة البديل']].filter(x=>x && x!==NO_RESPONSE);
  if (attachmentFields.length !== 1) throw Error('أرفق صورة واحدة في أحد الحقلين فقط');
  const value = attachmentFields[0];
  const matches = [...value.matchAll(/https:\/\/[^\s)<>"']+/g)].map(x=>x[0]);
  if (matches.length !== 1 || !imageUrl(matches[0])) throw Error('يجب إرفاق صورة واحدة من مرفقات GitHub المسموحة');
  return {targetPages:selection === 'offers.html' ? ['offers.html'] : ['offers.html','index.html'],mode,title,description,occasionDate,imageUrl:matches[0]};
}
function authorized(association, permission) {
  return ['OWNER','MEMBER','COLLABORATOR'].includes(association) && ['admin','maintain','write'].includes(permission);
}
module.exports = {parse, imageUrl, validDate, authorized, AUTO, REVIEW};
