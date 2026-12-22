/* TarvyX app shell: mobile navigation drawer, theme toggle, responsive tables. */
(function () {
  var body = document.body;
  var sidebar = document.getElementById('sidebar') || document.querySelector('.sidebar');

  // ── Navigation drawer (phones & tablets) ──────────────────────────
  function openNav() { if (!sidebar) return; sidebar.classList.add('open'); body.classList.add('nav-open'); }
  function closeNav() { if (!sidebar) return; sidebar.classList.remove('open'); body.classList.remove('nav-open'); }
  if (sidebar && !document.querySelector('.sb-overlay')) {
    var ov = document.createElement('div');
    ov.className = 'sb-overlay';
    sidebar.insertAdjacentElement('afterend', ov);
  }
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-nav-open]')) { e.preventDefault(); sidebar && sidebar.classList.contains('open') ? closeNav() : openNav(); return; }
    if (e.target.closest('[data-nav-close]') || e.target.classList.contains('sb-overlay')) { closeNav(); return; }
    // following a link inside the drawer closes it
    if (sidebar && sidebar.classList.contains('open') && e.target.closest('.sidebar a, .sidebar .nav-item')) closeNav();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeNav(); });
  window.matchMedia('(min-width: 1024px)').addEventListener('change', function (m) { if (m.matches) closeNav(); });
  window.tvOpenNav = openNav; window.tvCloseNav = closeNav;

  // ── Theme toggle (any element with data-theme-toggle) ─────────────
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-theme-toggle]');
    if (!t) return;
    var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    if (body.hasAttribute('data-theme')) body.setAttribute('data-theme', next);
    try { localStorage.setItem('tarvyx_theme', next); } catch (err) {}
  });

  // ── Wide tables scroll sideways inside their card on small screens ─
  function wrapTables(root) {
    (root || document).querySelectorAll('.page table, .tp-content table, main table').forEach(function (t) {
      if (t.closest('.table-wrap') || t.closest('.tt-grid') || t.dataset.nowrap !== undefined) return;
      var w = document.createElement('div');
      w.className = 'table-wrap';
      t.parentNode.insertBefore(w, t);
      w.appendChild(t);
    });
  }
  wrapTables();
  window.tvWrapTables = wrapTables;
})();

/* Admin account forms: password generator + live strength meter */
(function () {
  var WORDS = ['Coral','Falcon','Maple','Orbit','Pixel','River','Solar','Tiger','Cedar','Comet','Delta','Ember','Frost','Harbor','Indigo','Jade','Lotus','Meteor','Nova','Onyx','Prism','Quartz','Raven','Sage','Topaz','Violet','Willow','Zephyr'];
  function rnd(n) { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
  function generate() { return WORDS[rnd(WORDS.length)] + '-' + WORDS[rnd(WORDS.length)] + '-' + (10 + rnd(90)); }
  function score(pw, emptyMsg) {
    if (!pw) return { lvl: 0, msg: emptyMsg || 'Leave blank and one will be generated' };
    if (pw.length < 8) return { lvl: 1, msg: 'Too short — at least 8 characters' };
    if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return { lvl: 1, msg: 'Add both letters and numbers' };
    var s = 2 + (pw.length >= 12 ? 1 : 0) + (/[^A-Za-z0-9]/.test(pw) && /[A-Z]/.test(pw) && /[a-z]/.test(pw) ? 1 : 0);
    return { lvl: Math.min(s, 4), msg: ['', '', 'Good', 'Strong', 'Very strong'][Math.min(s, 4)] };
  }
  function update(inp) {
    var m = document.getElementById(inp.dataset.pwMeter); if (!m) return;
    var r = score(inp.value, inp.dataset.emptyMsg); m.dataset.lvl = r.lvl; m.querySelector('span').textContent = r.msg;
    inp.setCustomValidity(r.lvl === 1 ? r.msg : '');
  }
  document.querySelectorAll('[data-pw-meter]').forEach(function (inp) { inp.addEventListener('input', function () { update(inp); }); update(inp); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-pw-generate]'); if (!b) return;
    var inp = document.getElementById(b.dataset.pwGenerate); inp.value = generate(); update(inp); inp.focus(); inp.select();
  });
})();
