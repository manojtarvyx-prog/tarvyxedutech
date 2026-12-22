/* Account menu (templates/_account_menu.html): opens right where you click.
 * Click your picture/name -> the panel opens next to it (below in the top bar, above in the
 * sidebar). Closes on a second click, a click elsewhere, Escape, or when a link is chosen.
 * Arrow keys move between the items. Positioned with `fixed` so a scrolling sidebar can't
 * cut it off, and kept inside the screen on phones. */
(function () {
  "use strict";
  if (window.__txAcct) return;
  window.__txAcct = true;
  var open = null; // { root, btn, menu }

  function place(o) {
    var r = o.btn.getBoundingClientRect(), m = o.menu, gap = 8, pad = 10;
    var w = Math.min(300, window.innerWidth - pad * 2);
    m.style.width = w + "px";
    if (o.root.classList.contains("acct--side")) {
      var left = Math.min(Math.max(pad, r.left), window.innerWidth - w - pad);
      m.style.left = left + "px";
      m.style.top = "auto";
      m.style.bottom = Math.max(pad, window.innerHeight - r.top + gap) + "px";
    } else {
      var right = Math.max(pad, window.innerWidth - r.right);
      if (window.innerWidth - right - w < pad) right = window.innerWidth - w - pad;
      m.style.right = right + "px";
      m.style.left = "auto";
      m.style.bottom = "auto";
      m.style.top = (r.bottom + gap) + "px";
    }
  }

  function items(o) { return Array.prototype.slice.call(o.menu.querySelectorAll('[role="menuitem"]')); }

  function close(focusBack) {
    if (!open) return;
    var o = open;
    open = null;
    o.menu.classList.remove("on");
    o.btn.setAttribute("aria-expanded", "false");
    o.root.classList.remove("is-open");
    setTimeout(function () { if (!o.menu.classList.contains("on")) o.menu.hidden = true; }, 160);
    if (focusBack) o.btn.focus();
  }

  function show(root, viaKey) {
    var btn = root.querySelector(".acct-trigger"), menu = root.querySelector(".acct-menu");
    if (!btn || !menu) return;
    close(false);
    open = { root: root, btn: btn, menu: menu };
    menu.hidden = false;
    place(open);
    void menu.offsetWidth;
    menu.classList.add("on");
    root.classList.add("is-open");
    btn.setAttribute("aria-expanded", "true");
    if (viaKey) { var it = items(open); if (it[0]) it[0].focus(); }
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest(".acct-trigger");
    if (btn) {
      var root = btn.closest("[data-acct]");
      e.preventDefault();
      if (open && open.root === root) close(false); else show(root, e.detail === 0);
      return;
    }
    if (open && !open.menu.contains(e.target)) close(false);
    else if (open && e.target.closest && e.target.closest('[role="menuitem"]')) {
      // a link was chosen: leave the panel open just long enough to show its spinner
      setTimeout(function () { close(false); }, 900);
    }
  });

  document.addEventListener("keydown", function (e) {
    if (!open) return;
    if (e.key === "Escape") { e.preventDefault(); close(true); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") {
      var it = items(open), i = it.indexOf(document.activeElement);
      e.preventDefault();
      if (e.key === "Home") i = 0;
      else if (e.key === "End") i = it.length - 1;
      else i = (i + (e.key === "ArrowDown" ? 1 : -1) + it.length) % it.length;
      if (it[i]) it[i].focus();
    }
    if (e.key === "Tab" && !open.menu.contains(document.activeElement)) close(false);
  });

  window.addEventListener("resize", function () { if (open) place(open); });
  window.addEventListener("scroll", function () { if (open) place(open); }, true);
  window.addEventListener("pageshow", function () { close(false); });
})();
