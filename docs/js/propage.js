// Daily Hishab — pro.html (a page shared OUTSIDE the app): how to get a License Key, from config.js.
(function () {
  var c = window.DH_CONFIG || {}, how = document.getElementById('how'), wa = document.getElementById('wa'), n = String(c.WHATSAPP || '').replace(/\D/g, '');
  if (c.UPGRADE_HELP && how) how.textContent = c.UPGRADE_HELP;
  if (n && wa) { wa.href = 'https://wa.me/' + n + '?text=' + encodeURIComponent('Assalamu alaikum. I want Daily Hishab Pro (a License Key).\nMy Google account: '); wa.hidden = false; }
})();
