(function () {
  'use strict';
  var bot = document.querySelector('a.fab[href*="967735539107"]');
  if (!bot) {
    bot = document.createElement('a');
    bot.innerHTML = '<span class="hospital-bot-number" dir="ltr">735539107</span>';
    document.body.appendChild(bot);
  }
  bot.classList.add('hospital-bot');
  var botBase = 'https://wa.me/967735539107';
  function contextFor(el) {
    var area = el && el.closest('article,section');
    var title = area && area.querySelector('h1,h2,h3');
    if (!title && location.hash) {
      var id; try { id=decodeURIComponent(location.hash.slice(1)); } catch (_) { id=''; }
      var target = document.getElementById(id);
      if (target) title = target.matches('h1,h2,h3') ? target : target.querySelector('h1,h2,h3');
    }
    title = title || document.querySelector('h1') || document.querySelector('title');
    return title ? title.textContent.replace(/\s+/g,' ').trim().slice(0,120) : 'مستشفى الأنهار التخصصي';
  }
  function deepLink(title) { return botBase + '?text=' + encodeURIComponent('السلام عليكم، أود الاستفسار عن ' + title + ' في مستشفى الأنهار التخصصي.'); }
  function setBotContext() {
    var cards = Array.prototype.slice.call(document.querySelectorAll('article[data-offer]'));
    var active = cards.find(function (card) { var r=card.getBoundingClientRect(); return r.top < innerHeight * .6 && r.bottom > innerHeight * .4; });
    bot.href = deepLink(contextFor(active));
  }
  bot.target = '_blank'; bot.rel = 'noopener noreferrer';
  document.addEventListener('click',function (event) {
    var link=event.target.closest('a[href^="https://wa.me/967735539107"]');
    if (link && link !== bot) link.href=deepLink(contextFor(link));
  });
  window.addEventListener('hashchange',setBotContext);
  setBotContext();
  bot.setAttribute('aria-label', 'بوت واتساب للرد التلقائي 735539107');
  bot.title = 'بوت واتساب للرد التلقائي';
  if (!bot.querySelector('.hospital-bot-icons')) {
  var icons = document.createElement('span');
  icons.className = 'hospital-bot-icons';
  icons.setAttribute('aria-hidden', 'true');
  icons.innerHTML = '<svg class="hospital-bot-robot" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 3v3M10.5 3h3M5 10V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-2M3 10v4M21 10v4M8 21h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="9" cy="11" r="1.25" fill="currentColor"/><circle cx="15" cy="11" r="1.25" fill="currentColor"/><path d="M9 15h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><svg class="hospital-bot-whatsapp" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M20.6 11.6a8.6 8.6 0 0 1-12.9 7.5L3 20.4l1.3-4.5a8.6 8.6 0 1 1 16.3-4.3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.7 7.9c.3-.2.7-.2.9.2l.9 1.6c.1.3 0 .5-.3.8l-.5.5c.5 1 1.4 1.9 2.4 2.4l.5-.5c.3-.3.5-.4.8-.3l1.6.9c.4.2.4.6.2.9-.4.7-1 1.1-1.7 1.1-2.2-.2-5.8-3.6-6-5.9 0-.7.5-1.3 1.2-1.7Z" fill="currentColor"/></svg>';
  bot.prepend(icons);
  }
  // Keep fixed actions away from visible controls where the viewport permits.
  // This does not remove content or change the search data.
  var timer;
  function place() {
    setBotContext();
    var floats = [bot];
    var controls = Array.prototype.slice.call(document.querySelectorAll('a[href],button,input:not([type="hidden"]),select,textarea,summary,[data-services-search-panel]'))
      .filter(function (el) {
        if (floats.some(function (f) { return f === el || f.contains(el); })) return false;
        var r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false;
        var s = getComputedStyle(el);
        return s.visibility !== 'hidden' && s.display !== 'none';
      }).map(function (el) { return el.getBoundingClientRect(); });
    function area(a,b) { return Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)); }
    var placed=[];
    var editing = document.activeElement && document.activeElement.matches('input,textarea,select');
    floats.forEach(function (el) {
      var r=el.getBoundingClientRect(), base=12;
      var best=base, bestScore=Infinity;
      // During form editing, stay in the lower band so centered results remain readable.
      var limit=editing ? Math.min(innerHeight-r.height-56,base+160) : innerHeight-r.height-56;
      for (var bottom=base; bottom<=limit; bottom+=16) {
        var candidate={left:r.left,right:r.right,top:innerHeight-bottom-r.height,bottom:innerHeight-bottom};
        var score=controls.reduce(function (sum,box) {return sum+area(candidate,box);},0)+placed.reduce(function (sum,box) {return sum+area(candidate,box)*10;},0);
        if (score<bestScore) { best=bottom; bestScore=score; }
        if (score===0) break;
      }
      el.style.setProperty('bottom', 'calc('+best+'px + env(safe-area-inset-bottom))', 'important');
      placed.push({left:r.left,right:r.right,top:innerHeight-best-r.height,bottom:innerHeight-best});
    });
  }
  function schedule() { clearTimeout(timer); timer=setTimeout(place,80); }
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule,{passive:true});
  document.addEventListener('focusin',function (event) {
    if (event.target.matches('input,textarea,select')) {
      bot.style.setProperty('bottom','calc(12px + env(safe-area-inset-bottom))','important');
    }
    schedule();
  });
  document.addEventListener('load',schedule,true);
  if (window.ResizeObserver && document.querySelector('main')) new ResizeObserver(schedule).observe(document.querySelector('main'));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
  schedule(); setTimeout(schedule,1000);
})();
