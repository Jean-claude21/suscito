// Before the first paint: the language and the theme kept on this device.
(function () {
  var kept = function (name) {
    var found = document.cookie.match('(?:^|; )suscito_' + name + '=([a-z]+)');
    return found && found[1];
  };
  var lang = kept('lang') || (/^fr/i.test(navigator.language) ? 'fr' : 'en');
  document.documentElement.lang = lang === 'en' ? 'en' : 'fr';
  var dark = matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = kept('theme') || (dark ? 'dark' : 'light');
})();
