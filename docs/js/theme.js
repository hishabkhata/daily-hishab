// Daily Hishab — colour themes. One list, used twice: the theme chosen on this device is applied here before the
// first paint (by setting the colour variables of css/app.css), and Settings → Appearance shows the same list.
// Plain script (no module), so it runs before anything is drawn.
(function () {
  // key, name, group, colours of the coloured top (left → right; two or three), main colour (buttons, links, chips),
  // and for a colour set: the accent (the round + and the balance coin) and the colour of the sign on it.
  var LIST = [
    ['green', 'Green', 'One colour', ['#01452E', '#0B7A55'], '#059669'],
    ['blue', 'Sky blue', 'One colour', ['#0B2A5B', '#1B56B8'], '#1D5FD1'],
    ['indigo', 'Indigo', 'One colour', ['#1E1B4B', '#3730A3'], '#4F46E5'],
    ['purple', 'Purple', 'One colour', ['#2A1A5E', '#5B37B5'], '#6D3FD1'],
    ['teal', 'Teal', 'One colour', ['#0C2F3A', '#127487'], '#0E7C8C'],
    ['rose', 'Rose', 'One colour', ['#6B0F33', '#B0184F'], '#D61F69'],
    ['orange', 'Orange', 'One colour', ['#7A2E0E', '#C2410C'], '#D9530E'],
    ['graphite', 'Graphite', 'One colour', ['#0F172A', '#334155'], '#334155'],
    ['ocean', 'Ocean', 'Gradient', ['#0369A1', '#1D4ED8', '#4338CA'], '#1D4ED8'],
    ['aurora', 'Aurora', 'Gradient', ['#047857', '#0E7490', '#4338CA'], '#0E7490'],
    ['sunset', 'Sunset', 'Gradient', ['#C2410C', '#BE185D'], '#C2255C'],
    ['berry', 'Berry', 'Gradient', ['#6D28D9', '#BE185D'], '#7C3AED'],
    ['dusk', 'Dusk', 'Gradient', ['#1E3A8A', '#7E22CE', '#BE185D'], '#7E22CE'],
    ['navygold', 'Navy, Blue & Gold', 'Colour set', ['#0B2545', '#13315C'], '#1E4FC2', '#F5B301', '#1B1B1B'],
    ['forestamber', 'Forest & Amber', 'Colour set', ['#14532D', '#166534'], '#15803D', '#F59E0B', '#1B1B1B'],
    ['tealcoral', 'Teal & Coral', 'Colour set', ['#0F4C5C', '#136F63'], '#0E7C8C', '#F2684F', '#FFFFFF'],
    ['plumrose', 'Plum, Violet & Rose', 'Colour set', ['#3B1447', '#6B2A6E'], '#7E22CE', '#F43F7A', '#FFFFFF'],
    ['charlime', 'Charcoal & Lime', 'Colour set', ['#111827', '#1F2937'], '#374151', '#A3E635', '#1B1B1B']
  ];
  var KEYS = ['--pr', '--ph', '--pl', '--gb', '--prgb', '--brand', '--brand2', '--gh', '--fab', '--fabx', '--fabrgb'];
  function rgb(h) { h = h.replace('#', ''); return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
  function mix(h, to, p) { var a = rgb(h), b = rgb(to), s = '#', i, v; for (i = 0; i < 3; i++) { v = Math.round(a[i] * (1 - p) + b[i] * p).toString(16); s += v.length < 2 ? '0' + v : v; } return s.toUpperCase(); }
  function find(key) { for (var i = 0; i < LIST.length; i++) if (LIST[i][0] === key) return LIST[i]; return null; }
  function vars(t) {
    var c = t[3], pr = t[4], v = { '--pr': pr, '--ph': mix(pr, '#000000', 0.18), '--pl': mix(pr, '#FFFFFF', 0.93), '--gb': mix(pr, '#FFFFFF', 0.82), '--prgb': rgb(pr).join(','), '--brand': c[0], '--brand2': c[c.length - 1], '--gh': 'linear-gradient(90deg,' + c.join(',') + ')' };
    if (t[5]) { v['--fab'] = t[5]; v['--fabx'] = t[6] || '#FFFFFF'; v['--fabrgb'] = rgb(t[5]).join(','); }
    return v;
  }
  function apply(key) {
    var t = find(key) || LIST[0], root = document.documentElement, i, k, v;
    for (i = 0; i < KEYS.length; i++) root.style.removeProperty(KEYS[i]);
    if (t[0] === 'green') root.removeAttribute('data-theme');            // green is what css/app.css says by itself
    else { root.setAttribute('data-theme', t[0]); v = vars(t); for (k in v) root.style.setProperty(k, v[k]); }
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', t[3][0]);
    return t[0];
  }
  window.DH_THEMES = LIST;
  window.dhThemeNow = function () { return document.documentElement.getAttribute('data-theme') || 'green'; };
  window.dhTheme = function (key) { var k = apply(key); try { if (k === 'green') localStorage.removeItem('dh_theme'); else localStorage.setItem('dh_theme', k); } catch (e) { /* kept for this visit only */ } return k; };
  var saved = null; try { saved = localStorage.getItem('dh_theme'); } catch (e) { /* storage blocked: green */ }
  if (saved) apply(saved);
})();
