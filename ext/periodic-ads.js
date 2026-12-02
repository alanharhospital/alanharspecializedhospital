(function () {
  'use strict';
  var script = document.currentScript;
  var base = script && script.src ? new URL('../', script.src) : new URL('./', document.baseURI);
  var root = document.getElementById('periodic-ads');
  var data = window.PeriodicAds;
  if (!root || !data || !Array.isArray(data.items)) return;
  var target = root.getAttribute('data-page') || 'offers.html';
  var selected = target === 'index.html' ? (data.byPage && data.byPage['index.html'] || []) : data.items;
  if (!selected.length) return;
  var items = selected.slice(0, 12);
  var heading = document.createElement('h2');
  heading.textContent = 'الإعلانات الدورية';
  root.appendChild(heading);
  var grid = document.createElement('div'); grid.className = 'periodic-ads-grid';
  var objects = [];
  items.forEach(function (item) {
    var figure = document.createElement('figure');
    var link = document.createElement('a');
    var image = document.createElement('img');
    var caption = document.createElement('figcaption');
    var target = new URL(item.image.slice(1), base).href;
    link.href = target;
    if (item.width && item.height) { image.width = item.width; image.height = item.height; }
    image.src = target; image.alt = item.description; image.loading = 'lazy'; image.decoding = 'async';
    caption.textContent = item.title;
    if (item.content) { var details = document.createElement('p'); details.textContent = item.content; caption.appendChild(details); }
    link.appendChild(image); figure.appendChild(link); figure.appendChild(caption); grid.appendChild(figure);
    var object = {'@type':'ImageObject',contentUrl:'https://alanharhospital.com'+item.image,name:item.title,description:item.description};
    if (item.createdAt) object.dateCreated = item.createdAt; else object.datePublished = item.date;
    objects.push(object);
  });
  root.appendChild(grid);
  if (target === 'offers.html' && data.hasArchive) {
    var archive = document.createElement('a'); archive.className = 'periodic-ads-archive-link';
    archive.href = new URL('periodic-ads/archive/page-1/', base).href;
    archive.textContent = 'عرض أرشيف الإعلانات'; root.appendChild(archive);
  }
  var schema = document.createElement('script'); schema.type = 'application/ld+json';
  schema.textContent = JSON.stringify({'@context':'https://schema.org','@type':'ImageGallery',name:'الإعلانات الدورية',image:objects});
  document.head.appendChild(schema);
})();
