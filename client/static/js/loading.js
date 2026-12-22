/* TarvyX loading feedback for every portal: the spinner appears exactly where you clicked.
 *
 *  - Press a button (sign in, save, submit...): it keeps its size and shows a spinning ring
 *    with what is happening, in plain words: "Signing you in…", "Saving…", "Sending…".
 *    If it takes longer the button itself says so, like a person would:
 *    "Still signing you in…" -> "Almost there…" -> "Slow connection, hang on…".
 *    After 30 s the button works again and a short note right under it explains why.
 *  - Click a menu item, card or link to another page: its icon turns into a spinning ring
 *    (or a small ring appears right after the words when there is no icon). Nothing is
 *    shown at the top of the page, and nothing flashes when the next page is instant.
 *  - Double clicks are ignored while something is already being sent.
 *  - Coming back with the browser's Back button resets everything.
 *
 *  Opt out on a link or form with data-no-loader. Forms that download a file
 *  (action contains "download"/"export") get the button ring, then reset by themselves.
 */
(function () {
  "use strict";
  if (window.__txLoading) return;
  window.__txLoading = true;

  var VERBS = [
    [/^(sign|log)\s*in\b/i, "Signing you in"], [/^sign\s*up|^register|^create account/i, "Creating your account"],
    [/^(sign|log)\s*out/i, "Signing you out"], [/^save/i, "Saving"], [/^submit/i, "Submitting"],
    [/^send code|^get code|^email (me|a) code/i, "Sending your code"], [/^send/i, "Sending"], [/^verify|^confirm code/i, "Checking the code"],
    [/^reset/i, "Resetting"], [/^change password|^set (new )?password|^update password/i, "Updating your password"],
    [/^create/i, "Creating"], [/^add/i, "Adding"], [/^update/i, "Updating"], [/^delete/i, "Deleting"], [/^remove/i, "Removing"],
    [/^upload/i, "Uploading"], [/^assign/i, "Assigning"], [/^mark/i, "Saving attendance"], [/^post/i, "Posting"],
    [/^reply/i, "Sending your reply"], [/^search|^find|^filter/i, "Searching"], [/^approve/i, "Approving"],
    [/^reject|^decline/i, "Declining"], [/^pay/i, "Processing payment"], [/^download/i, "Preparing your download"],
    [/^back up|^backup/i, "Backing up"], [/^restore/i, "Restoring your data"], [/^unlock/i, "Unlocking"], [/^lock|^freeze/i, "Locking"], [/^generate/i, "Generating"],
    [/^apply/i, "Applying"], [/^start/i, "Starting"], [/^join/i, "Joining"], [/^book/i, "Booking"], [/^continue|^next/i, "Continuing"],
    [/^test|^check/i, "Checking"], [/^enable|^turn on/i, "Turning it on"], [/^disable|^turn off/i, "Turning it off"],
    [/^answer/i, "Sending your answer"], [/^publish/i, "Publishing"], [/^import/i, "Importing"], [/^link/i, "Linking"]
  ];

  function clean(s) { return (s || "").replace(/\s+/g, " ").replace(/[…\.]+$/, "").trim(); }
  function verbFor(label) {
    label = clean(label);
    for (var i = 0; i < VERBS.length; i++) if (VERBS[i][0].test(label)) return VERBS[i][1];
    return "Working on it";
  }

  var timers = [], activeBtn = null, activeLink = null;
  function later(ms, fn) { timers.push(setTimeout(fn, ms)); }
  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  function btnText(t) {
    if (activeBtn) {
      var el = activeBtn.querySelector(".tx-btn-text");
      if (el) { el.textContent = t; el.style.animation = "none"; void el.offsetWidth; el.style.animation = ""; }
      else if (activeBtn.tagName === "INPUT") activeBtn.value = t;
    }
  }

  // A short note placed right under the button that was pressed (only after a long wait).
  function hint(text) {
    if (!activeBtn || !activeBtn.parentNode) return;
    var h = document.createElement("p");
    h.className = "tx-hint";
    h.setAttribute("role", "status");
    h.textContent = text;
    activeBtn.insertAdjacentElement("afterend", h);
  }

  // ── Buttons ──────────────────────────────────────────────────────────────
  function busyButton(btn, verb) {
    if (!btn || btn.classList.contains("tx-busy")) return;
    var r = btn.getBoundingClientRect();
    btn.dataset.txHtml = btn.tagName === "INPUT" ? btn.value : btn.innerHTML;
    btn.style.minWidth = Math.ceil(r.width) + "px";
    btn.classList.add("tx-busy");
    btn.setAttribute("aria-busy", "true");
    btn.setAttribute("aria-disabled", "true");
    // Not `disabled`: a disabled button would drop its name/value from the form being sent.
    if (btn.tagName === "INPUT") btn.value = verb + "…";
    else btn.innerHTML = '<span class="tx-btn-label"><span class="tx-btn-spin" aria-hidden="true"></span><span class="tx-btn-text">' + verb + "…</span></span>";
    activeBtn = btn;
  }

  function runButton(verb, opts) {
    opts = opts || {};
    var v = verb || "Loading";
    later(4000, function () {
      btnText("Still " + v.charAt(0).toLowerCase() + v.slice(1) + "…");
      if (activeBtn) activeBtn.classList.add("tx-busy-slow");
    });
    later(9000, function () { btnText("Almost there…"); });
    later(16000, function () { btnText("Slow connection, hang on…"); });
    later(30000, function () {
      hint("This is taking too long. Check your internet, then try again.");
      restore(true);
    });
    if (opts.autoReset) later(opts.autoReset, function () { stop(); });
  }

  // ── Links: the clicked item's icon becomes the ring ─────────────────────
  function firstIcon(a) {
    var kids = a.children;
    for (var i = 0; i < kids.length && i < 3; i++) {
      var k = kids[i], tag = k.tagName;
      if (tag === "svg" || tag === "IMG") return k;
      // icon wrapped in a small span/div (e.g. <span class="ic"><svg/></span>)
      if ((tag === "SPAN" || tag === "DIV" || tag === "I") && k.children.length === 1 && !clean(k.textContent) &&
          (k.firstElementChild.tagName === "svg" || k.firstElementChild.tagName === "IMG")) return k;
    }
    return null;
  }

  function busyLink(a) {
    if (!a || a.classList.contains("tx-link-busy")) return;
    restoreLinks();
    var ring = document.createElement("span");
    ring.className = "tx-link-spin";
    ring.setAttribute("aria-hidden", "true");
    var icon = firstIcon(a);
    if (icon) {
      var r = icon.getBoundingClientRect();
      var size = Math.max(14, Math.min(28, Math.round(Math.min(r.width || 18, r.height || 18))));
      ring.style.width = ring.style.height = size + "px";
      icon.classList.add("tx-icon-hidden");
      icon.insertAdjacentElement("beforebegin", ring);
    } else {
      var cs = window.getComputedStyle(a);
      if (cs.display === "inline") {
        ring.classList.add("tx-after");            // a text link: the ring follows the words
      } else {
        ring.classList.add("tx-corner");           // a whole card/tile: the ring sits in its corner
        if (cs.position === "static") { a.dataset.txPos = "1"; a.style.position = "relative"; }
      }
      a.appendChild(ring);
    }
    a.classList.add("tx-link-busy");
    a.setAttribute("aria-busy", "true");
    activeLink = a;
    later(30000, function () { restoreLinks(); });
  }

  function restoreLinks() {
    document.querySelectorAll(".tx-link-spin").forEach(function (s) { s.remove(); });
    document.querySelectorAll(".tx-icon-hidden").forEach(function (i) { i.classList.remove("tx-icon-hidden"); });
    document.querySelectorAll(".tx-link-busy").forEach(function (a) {
      if (a.dataset.txPos) { a.style.position = ""; delete a.dataset.txPos; }
      a.classList.remove("tx-link-busy");
      a.removeAttribute("aria-busy");
    });
    activeLink = null;
  }

  function restore(keepHint) {
    document.querySelectorAll(".tx-busy").forEach(function (b) {
      if (b.dataset.txHtml != null) {
        if (b.tagName === "INPUT") b.value = b.dataset.txHtml; else b.innerHTML = b.dataset.txHtml;
        delete b.dataset.txHtml;
      }
      b.classList.remove("tx-busy", "tx-busy-slow");
      b.removeAttribute("aria-busy");
      b.removeAttribute("aria-disabled");
      b.style.minWidth = "";
      b.disabled = false;
    });
    document.querySelectorAll("form[data-tx-busy]").forEach(function (f) { delete f.dataset.txBusy; });
    if (!keepHint) document.querySelectorAll(".tx-hint").forEach(function (h) { h.remove(); });
    restoreLinks();
    activeBtn = null;
  }

  function stop() { clearTimers(); restore(false); }

  // For pages' own scripts: TxLoading.start("Saving") marks the focused button busy.
  function start(verb, opts) {
    clearTimers();
    var el = document.activeElement;
    if (el && (el.tagName === "BUTTON" || (el.tagName === "INPUT" && /submit|button/.test(el.type)))) busyButton(el, verb || "Loading");
    runButton(verb, opts);
  }

  // ── Forms ────────────────────────────────────────────────────────────────
  document.addEventListener("submit", function (e) {
    var f = e.target;
    if (!(f instanceof HTMLFormElement)) return;
    if (f.dataset.txBusy) { e.preventDefault(); return; }            // already sending: ignore double clicks
    if (e.defaultPrevented || f.hasAttribute("data-no-loader")) return; // handled by the page's own script
    if (f.target && f.target !== "_self") return;
    var btn = e.submitter || f.querySelector('button[type="submit"], button:not([type]), input[type="submit"]');
    if (btn && btn.hasAttribute("data-no-loader")) return;
    var label = btn ? (btn.tagName === "INPUT" ? btn.value : btn.textContent) : "";
    var verb = verbFor(label);
    var action = (f.getAttribute("action") || "").toLowerCase();
    var download = /download|export|\.csv|\.zip|payslip/.test(action) || f.hasAttribute("data-download");
    clearTimers();
    document.querySelectorAll(".tx-hint").forEach(function (h) { h.remove(); });
    f.dataset.txBusy = "1";
    // If the page's own code already disabled the button and wrote its own text, leave that text.
    if (btn && !btn.disabled) busyButton(btn, verb);
    else if (btn) activeBtn = btn;
    runButton(verb, download ? { autoReset: 5000 } : null);
  });

  // ── Links to other pages ─────────────────────────────────────────────────
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a || a.hasAttribute("data-no-loader") || a.hasAttribute("download")) return;
    if (a.target && a.target !== "_self") return;
    var href = a.getAttribute("href");
    if (!href || href.charAt(0) === "#" || /^(mailto|tel|javascript|sms|whatsapp):/i.test(href)) return;
    var url;
    try { url = new URL(a.href, location.href); } catch (_) { return; }
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return; // same page, just a jump
    if (/\.(pdf|zip|csv|xlsx|docx|png|jpe?g|mp4)$/i.test(url.pathname) || /\/static\/uploads\//.test(url.pathname)) return;
    clearTimers();
    busyLink(a);
  }, false);

  // ── Reset when a page is shown again (Back button, bfcache) ─────────────
  window.addEventListener("pageshow", function () { stop(); });
  window.addEventListener("pagehide", function () { clearTimers(); });

  window.TxLoading = { start: start, stop: stop, busy: busyButton, busyLink: busyLink };
})();
