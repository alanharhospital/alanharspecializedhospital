(function () {
  'use strict';
  var base = document.currentScript && document.currentScript.src ? new URL('../', document.currentScript.src) : null;
  if (base && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(new URL('sw.js', base).href).catch(function () { /* Website works without the service worker. */ });
    });
  }
})();
