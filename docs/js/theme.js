// Daily Hishab — the colour theme chosen on this device (Settings → Appearance), applied before the first paint.
(function () {
  try {
    var t = localStorage.getItem('dh_theme'), bar = { blue: '#0B2A5B', purple: '#2A1A5E', teal: '#0C2F3A' }[t];
    if (!bar) return;
    document.documentElement.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', bar);
  } catch (e) { /* storage blocked: the default green */ }
})();
