/* Help Desk reply alerts for every portal.
 *
 * Every 30 seconds (only while the tab is visible) the page asks the server whether a
 * Help Desk reply is waiting. When a new one arrives:
 *   - a short two-note chime plays (made in the browser, no sound file),
 *   - a small note slides in at the bottom-right: "Support replied to TKT-0012 · Open",
 *   - the Help Desk item in the menu shows a red count.
 * Students, teachers and parents hear about replies to their tickets; admins hear about
 * new messages from users that are waiting for an answer.
 * Each reply is announced once (remembered in this browser). Turn the sound off with
 * the bell button in the note; the choice is remembered.
 */
(function () {
  "use strict";
  if (window.__txHelpdeskAlerts) return;
  window.__txHelpdeskAlerts = true;

  var path = location.pathname;
  if (/\/login|\/forgot|\/verify|\/set-password|\/aggie\//.test(path)) return;
  var portal = /^\/admin(\/|$)/.test(path) ? "admin" : /^\/teacher(\/|$)/.test(path) ? "teacher" : /^\/parent(\/|$)/.test(path) ? "parent" : "student";
  var HELP = { admin: "/admin/tickets", teacher: "/teacher/helpdesk", parent: "/parent/helpdesk", student: "/helpdesk" }[portal];
  var KEY = "tx-hd-seen-" + portal, MUTE = "tx-hd-mute";
  var POLL = 30000, timer = null;

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function seen() { try { return JSON.parse(store(KEY) || "{}"); } catch (e) { return {}; } }

  // ── Sound: a soft two-note chime with Web Audio ─────────────────────────
  var ctx = null;
  function unlock() {
    if (ctx) return;
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; }
  }
  ["pointerdown", "keydown", "touchstart"].forEach(function (ev) { addEventListener(ev, unlock, { once: true, passive: true }); });
  function chime() {
    if (store(MUTE) === "1" || !ctx) return;
    try {
      if (ctx.state === "suspended") ctx.resume();
      var t = ctx.currentTime;
      [[880, 0], [1318.5, 0.14]].forEach(function (n) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t + n[1]);
        g.gain.exponentialRampToValueAtTime(0.18, t + n[1] + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + n[1] + 0.55);
        o.connect(g); g.connect(ctx.destination);
        o.start(t + n[1]); o.stop(t + n[1] + 0.6);
      });
    } catch (e) { /* sound is a nice-to-have */ }
  }

  // ── Badge on the Help Desk menu item ────────────────────────────────────
  function badge(count) {
    document.querySelectorAll('a[href="' + HELP + '"], a[href^="' + HELP + '?"]').forEach(function (a) {
      var b = a.querySelector(".tx-hd-badge");
      if (!count) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement("span"); b.className = "tx-hd-badge"; a.appendChild(b); }
      b.textContent = count > 9 ? "9+" : String(count);
      b.setAttribute("aria-label", count + " unread");
    });
  }

  // ── The note ─────────────────────────────────────────────────────────────
  function esc(s) { return String(s || "").replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function toast(title, item, more) {
    var box = document.getElementById("txHdToast");
    if (box) box.remove();
    box = document.createElement("div");
    box.id = "txHdToast";
    box.className = "tx-hd-toast";
    box.setAttribute("role", "status");
    var muted = store(MUTE) === "1";
    box.innerHTML =
      '<div class="tx-hd-toast-main"><strong>' + esc(title) + "</strong>" +
      "<span>" + esc(item.no) + " · " + esc(item.subject) + (more ? " (+" + more + " more)" : "") + "</span></div>" +
      '<a class="tx-hd-open" href="' + esc(item.url) + '">Open</a>' +
      '<button type="button" class="tx-hd-mute" aria-pressed="' + muted + '" title="' + (muted ? "Sound off" : "Sound on") + '">' + (muted ? "🔕" : "🔔") + "</button>" +
      '<button type="button" class="tx-hd-close" aria-label="Dismiss">×</button>';
    document.body.appendChild(box);
    requestAnimationFrame(function () { box.classList.add("in"); });
    box.querySelector(".tx-hd-close").onclick = function () { box.remove(); };
    box.querySelector(".tx-hd-mute").onclick = function (e) {
      var m = store(MUTE) === "1" ? "0" : "1"; store(MUTE, m);
      e.currentTarget.textContent = m === "1" ? "🔕" : "🔔";
      e.currentTarget.setAttribute("aria-pressed", String(m === "1"));
    };
    setTimeout(function () { if (box.isConnected) { box.classList.remove("in"); setTimeout(function () { box.remove(); }, 300); } }, 12000);
  }

  function check() {
    if (document.hidden) return;
    fetch("/api/helpdesk/alerts?portal=" + portal, { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : { items: [] }; })
      .then(function (d) {
        var items = d.items || [], was = seen(), now = {}, fresh = [];
        items.forEach(function (it) { var k = it.id + "@" + it.at; now[k] = 1; if (!was[k]) fresh.push(it); });
        badge(items.length);
        // Reading a ticket page counts as seeing it: don't announce the one on screen.
        fresh = fresh.filter(function (it) { return path !== it.url; });
        if (fresh.length) { chime(); toast(d.title || "New Help Desk reply", fresh[0], fresh.length - 1); }
        store(KEY, JSON.stringify(now));
      })
      .catch(function () {});
  }

  var css = document.createElement("style");
  css.textContent =
    ".tx-hd-badge{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;margin-left:auto;border-radius:9px;background:#DC2626;color:#fff;font-size:11px;font-weight:700;line-height:1}" +
    ".tx-hd-toast{position:fixed;right:20px;bottom:20px;z-index:9999;display:flex;align-items:center;gap:10px;max-width:min(420px,calc(100vw - 32px));padding:12px 12px 12px 16px;background:#1B1340;color:#fff;border-radius:8px;box-shadow:0 10px 30px rgba(15,26,51,.25);border-left:4px solid #8B5CF6;transform:translateY(16px);opacity:0;transition:transform .25s ease,opacity .25s ease;font:14px/1.35 var(--font-body,system-ui)}" +
    ".tx-hd-toast.in{transform:none;opacity:1}" +
    ".tx-hd-toast-main{display:flex;flex-direction:column;min-width:0;flex:1}.tx-hd-toast-main span{color:#C9D0DE;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".tx-hd-open{color:#C4B5FD;font-weight:700;text-decoration:none;padding:6px 8px;border-radius:6px}.tx-hd-open:hover{background:rgba(255,255,255,.08)}" +
    ".tx-hd-mute,.tx-hd-close{background:none;border:0;color:#C9D0DE;cursor:pointer;font-size:16px;width:30px;height:30px;border-radius:6px}.tx-hd-mute:hover,.tx-hd-close:hover{background:rgba(255,255,255,.08)}" +
    "@media (max-width:600px){.tx-hd-toast{left:16px;right:16px;bottom:16px;max-width:none}}" +
    "@media (prefers-reduced-motion:reduce){.tx-hd-toast{transition:none}}";
  document.head.appendChild(css);

  function start() { check(); timer = setInterval(check, POLL); }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) check(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
