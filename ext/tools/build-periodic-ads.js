#!/usr/bin/env node
'use strict';
// Build static, crawlable archive pages and the current gallery bundle.
// Add to ext/periodic-ads.json: {id, date: 'YYYY-MM-DD', image: '/file.jpg', title, description}.
// Each entry describes a real, already-published image with a verified, non-future UTC date.
// Run npm run --prefix ext build:periodic-ads before committing/deploying generated output.
// Published IDs and image paths are append-only; this tool never deletes files.
const fs = require('fs');
const path = require('path');
const {dimensions} = require('./image-dimensions.js');
const ROOT = path.resolve(__dirname, '../..');
const ORIGIN = 'https://alanharhospital.com';
const PER_PAGE = 12;
const EXISTING = ['/mener.png', '/women.jpg?v=2', '/teeth.jpg', '/result.jpg'];
const html = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const jsonForHtml = x => JSON.stringify(x).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const asUrl = image => ORIGIN + image;
const pageUrl = n => `${ORIGIN}/periodic-ads/archive/page-${n}/`;
function dateOk(value, today) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value && value <= today;
}
function validImage(root, image) {
  if (typeof image !== 'string' || !/^\/[A-Za-z0-9_./-]+\.(?:png|jpe?g|webp)$/i.test(image) || image.includes('//')) return false;
  const parts = image.slice(1).split('/');
  if (parts.some(part => part === '.' || part === '..' || part.startsWith('.') || !part)) return false;
  if (parts.length > 1 && !(parts[0] === 'ext' && parts[1] === 'media') && !(parts[0] === 'periodic-ads' && parts[1] === 'media')) return false;
  const file = path.join(root, ...parts);
  try {
    const realRoot = fs.realpathSync(root), realFile = fs.realpathSync(file);
    return realFile.startsWith(realRoot + path.sep) && fs.statSync(realFile).isFile();
  } catch (_) { return false; }
}
function validate(root, input, previous, today) {
  if (!input || input.version !== 1 || !Array.isArray(input.items)) throw Error('periodic-ads.json must contain version 1 and an items array');
  if (!previous || previous.version !== 1 || !Array.isArray(previous.items)) throw Error('Invalid periodic ads publication index');
  if (input.items.length > 120000) throw Error('Too many entries for one image sitemap');
  const ids = new Set(), sources = new Set();
  const items = input.items.map((item, i) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw Error(`Invalid entry ${i}`);
    const {id, date, image, title, description} = item;
    const targetPages = item.targetPages === undefined ? ['offers.html'] : item.targetPages;
    if (!Array.isArray(targetPages) || !targetPages.includes('offers.html') || targetPages.length > 2 || new Set(targetPages).size !== targetPages.length || targetPages.some(p => !['offers.html','index.html'].includes(p))) throw Error(`Entry ${id}: invalid targetPages`);
    if (item.occasionDate !== undefined && !dateOk(item.occasionDate, '9999-12-31')) throw Error(`Entry ${id}: invalid occasionDate`);
    if (item.createdAt !== undefined) {
      const time = new Date(item.createdAt);
      if (typeof item.createdAt !== 'string' || Number.isNaN(time.getTime()) || time.toISOString() !== item.createdAt || !item.createdAt.startsWith(date+'T')) throw Error(`Entry ${id}: invalid createdAt`);
    }
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || ids.has(id)) throw Error(`Invalid or duplicate id at entry ${i}`);
    if (!dateOk(date, today)) throw Error(`Entry ${id}: date must be a real, non-future YYYY-MM-DD`);
    if (!validImage(root, image) || sources.has(image) || EXISTING.map(s=>s.split('?')[0]).includes(image)) throw Error(`Entry ${id}: image is missing, duplicate, unsafe, or already in the offers cards`);
    for (const [field, value, max] of [['title',title,160],['description',description,500]]) {
      if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) throw Error(`Entry ${id}: invalid ${field}`);
    }
    if (item.content !== undefined && (typeof item.content !== 'string' || item.content.length > 2000 || /[\u0000-\u001f\u007f]/.test(item.content))) throw Error(`Entry ${id}: invalid content`);
    ids.add(id); sources.add(image);
    return {id,date,image,title:title.trim(),description:description.trim(),...(item.content ? {content:item.content.trim()} : {}),targetPages,...(item.occasionDate ? {occasionDate:item.occasionDate} : {}),...(item.createdAt ? {createdAt:item.createdAt} : {})};
  });
  const byId = new Map(items.map(item => [item.id,item]));
  for (const old of previous.items) {
    if (!old || typeof old.id !== 'string' || typeof old.image !== 'string') throw Error('Invalid prior publication index');
    const next = byId.get(old.id);
    if (!next || next.image !== old.image) throw Error(`Published entry ${old.id} or its original image path cannot be removed or replaced`);
  }
  return items.sort((a,b) => {
    if (a.date !== b.date) return a.date > b.date ? -1 : 1;
    const at=a.createdAt || a.date+'T00:00:00.000Z', bt=b.createdAt || b.date+'T00:00:00.000Z';
    if (at !== bt) return at > bt ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
function imageObject(item) {
  return {'@type':'ImageObject',contentUrl:asUrl(item.image),name:item.title,description:item.description,...(item.createdAt ? {dateCreated:item.createdAt} : {datePublished:item.date})};
}
function archivePage(items, number, pages) {
  const canonical = pageUrl(number);
  const gallery = {'@context':'https://schema.org','@type':'ImageGallery',name:'أرشيف الإعلانات',url:canonical,image:items.map(imageObject)};
  const cards = items.map(item => `      <figure id="${html(item.id)}"><a href="${html(item.image)}"><img src="${html(item.image)}" alt="${html(item.description)}" width="${item.width}" height="${item.height}" loading="lazy" decoding="async"></a><figcaption>${html(item.title)}${item.content ? `<p>${html(item.content)}</p>` : ''}</figcaption></figure>`).join('\n');
  const navigation = [number > 1 ? `<a href="/periodic-ads/archive/page-${number-1}/">السابق</a>` : '', number < pages ? `<a href="/periodic-ads/archive/page-${number+1}/">التالي</a>` : ''].filter(Boolean).join(' ');
  return `<!doctype html>\n<html lang="ar" dir="rtl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="robots" content="index,follow">\n<title>أرشيف الإعلانات | مستشفى الأنهار التخصصي</title>\n<link rel="canonical" href="${canonical}">\n<link rel="stylesheet" href="/ext/fonts/fonts.css?v=1">\n<link rel="stylesheet" href="/ext/periodic-ads.css?v=1">\n<link rel="stylesheet" href="/ext/floating-contact.css?v=1">\n<script type="application/ld+json">${jsonForHtml(gallery)}</script>\n</head>\n<body class="periodic-archive">\n<main class="periodic-ads">\n  <h1>أرشيف الإعلانات</h1>\n  <a href="/offers.html#periodic-ads">العروض والإعلانات</a>\n  <div class="periodic-ads-grid">\n${cards}\n  </div>\n  <nav aria-label="صفحات أرشيف الإعلانات">${navigation}</nav>\n</main>\n<script src="/ext/floating-contact.js?v=1" defer></script>\n</body>\n</html>\n`;
}
function socialPreview(source, item) {
  if (!item) return source;
  const start='<!-- ENH:START periodic-social -->', end='<!-- ENH:END periodic-social -->';
  if (source.split(start).length!==2 || source.split(end).length!==2 || source.indexOf(start)>source.indexOf(end)) throw Error('Missing or duplicate social preview markers');
  const a=source.indexOf(start)+start.length,b=source.indexOf(end);
  let block=source.slice(a,b);
  for (const [attr,key,value] of [
    ['property','og:description',item.description], ['property','og:image',asUrl(item.image)],
    ['property','og:image:alt',item.description], ['name','twitter:description',item.description], ['name','twitter:image',asUrl(item.image)]
  ]) {
    const pattern=new RegExp('(<meta\\s+'+attr+'="'+key+'"\\s+content=")[^"]*("\\s*/?>)','g');
    let n=0; block=block.replace(pattern,(_,before,after)=>{n++;return before+html(value)+after;});
    if(n!==1) throw Error('Missing or duplicate social tag: '+key);
  }
  return source.slice(0,a)+block+source.slice(b);
}
function sitemap(current, archives, home) {
  const group = (page, images) => `  <url>\n    <loc>${html(page)}</loc>\n${images.map(image => `    <image:image><image:loc>${html(asUrl(image))}</image:loc></image:image>`).join('\n')}\n  </url>`;
  const groups = [group(ORIGIN + '/offers.html', [...EXISTING, ...current.map(x=>x.image)])];
  if (home.length) groups.push(group(ORIGIN + '/', home.map(x=>x.image)));
  archives.forEach((items,i)=>groups.push(group(pageUrl(i+1),items.map(x=>x.image))));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${groups.join('\n')}\n</urlset>\n`;
}
function build(root = ROOT, today = new Date().toISOString().slice(0,10)) {
  const dataPath = path.join(root,'ext/periodic-ads.json');
  const indexPath = path.join(root,'ext/periodic-ads-index.json');
  const input = JSON.parse(fs.readFileSync(dataPath,'utf8'));
  const previous = fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath,'utf8')) : {version:1,items:[]};
  const items = validate(root,input,previous,today).map(item => ({...item, ...dimensions(path.join(root, item.image.slice(1)))}));
  for (const image of EXISTING) if (!validImage(root,image.split('?')[0])) throw Error('Missing existing offer image: '+image);
  const offers = items.filter(x=>x.targetPages.includes('offers.html'));
  const current = offers.slice(0,PER_PAGE), home = items.filter(x=>x.targetPages.includes('index.html')).slice(0,PER_PAGE), rest = offers.slice(PER_PAGE), archives=[];
  for (let i=0;i<rest.length;i+=PER_PAGE) archives.push(rest.slice(i,i+PER_PAGE));
  const archiveDir = path.join(root,'periodic-ads/archive');
  if (fs.existsSync(archiveDir)) for (const name of fs.readdirSync(archiveDir)) {
    const m = /^page-(\d+)$/.exec(name);
    if (m && Number(m[1]) > archives.length) throw Error('Existing archive page would become stale; no files were removed');
  }
  const sitemapPath = path.join(root,'sitemap.xml');
  const site = fs.readFileSync(sitemapPath,'utf8');
  const start = '  <!-- ENH:START periodic-ads -->', end = '  <!-- ENH:END periodic-ads -->';
  if (site.split(start).length !== 2 || site.split(end).length !== 2 || site.indexOf(start) > site.indexOf(end)) throw Error('Missing or duplicate sitemap markers');
  const archiveUrls = archives.map((_,i)=>`  <url><loc>${html(pageUrl(i+1))}</loc></url>`).join('\n');
  const nextSite = site.slice(0,site.indexOf(start)+start.length) + '\n' + (archiveUrls ? archiveUrls+'\n' : '') + site.slice(site.indexOf(end));
  // Everything is validated before the first output write.
  const output = [
    [path.join(root,'ext/periodic-ads-data.js'), `'use strict';\nwindow.PeriodicAds = ${jsonForHtml({items:current,hasArchive:archives.length>0,byPage:{'index.html':home}})};\n`],
    [indexPath, JSON.stringify({version:1,items:items.map(({id,image})=>({id,image}))},null,2)+'\n'],
    [path.join(root,'image-sitemap.xml'), sitemap(current,archives,home)],
    [sitemapPath, nextSite],
    [path.join(root,'offers.html'), socialPreview(fs.readFileSync(path.join(root,'offers.html'),'utf8'), current[0])]
  ];
  archives.forEach((page,i)=>output.push([path.join(archiveDir,`page-${i+1}`,'index.html'), archivePage(page,i+1,archives.length)]));
  for (const [file,content] of output) { fs.mkdirSync(path.dirname(file),{recursive:true}); fs.writeFileSync(file,content); }
  return {total:items.length,current:current.length,archivePages:archives.length,existing:EXISTING.length};
}
if (require.main === module) {
  try { console.log('Periodic ads built:',JSON.stringify(build())); }
  catch (e) { console.error('Periodic ads build failed:',e.message); process.exitCode=1; }
}
module.exports = {build,validate,PER_PAGE};
