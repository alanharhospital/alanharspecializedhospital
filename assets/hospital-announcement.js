(function () {
  'use strict';
  var opener = document.getElementById('announcement-open');
  var dialog = document.getElementById('announcement-dialog');
  var close = document.getElementById('announcement-close');
  var zoom = document.getElementById('announcement-zoom');
  var scroll = document.querySelector('.announcement-image-scroll');
  if (!opener || !dialog || typeof dialog.showModal !== 'function' || !close || !zoom || !scroll) return;
  opener.addEventListener('click', function (event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    dialog.showModal();
    close.focus();
  });
  zoom.addEventListener('click', function () {
    var active = scroll.classList.toggle('is-zoomed');
    zoom.setAttribute('aria-pressed', String(active));
    zoom.textContent = active ? 'تصغير الصورة' : 'تكبير الصورة';
  });
  close.addEventListener('click', function () { dialog.close(); });
  dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', function () {
    scroll.classList.remove('is-zoomed');
    zoom.setAttribute('aria-pressed', 'false');
    zoom.textContent = 'تكبير الصورة';
    opener.focus();
  });
}());
