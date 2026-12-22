/* "Collapse" for the side menu on every portal (desktop and laptop widths).
   Folds the menu down to icons only; each icon keeps its name as a tooltip.
   The choice is remembered in this browser (the page starts folded with no jump:
   see the early check in _head.html). Phones and tablets keep the slide-in menu. */
(function () {
  "use strict";
  var KEY = "tx-sb-mini", root = document.documentElement;
  function setMini(on) {
    root.classList.toggle("sb-mini", on);
    try { localStorage.setItem(KEY, on ? "1" : "0"); } catch (e) {}
    var b = document.getElementById("sbCollapse");
    if (b) {
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", on ? "Expand menu" : "Collapse menu");
      b.title = on ? "Expand menu" : "Collapse menu";
      b.querySelector(".sbc-text").textContent = on ? "Expand" : "Collapse";
    }
  }
  function init() {
    var sb = document.getElementById("sidebar");
    if (!sb || document.getElementById("sbCollapse")) return;
    // Names as tooltips when folded.
    sb.querySelectorAll(".nav-a").forEach(function (a) {
      var t = a.querySelector(".nav-tip"); if (t && !a.title) a.title = t.textContent.trim();
    });
    var btn = document.createElement("button");
    btn.type = "button"; btn.id = "sbCollapse"; btn.className = "sb-collapse";
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path class="sbc-arrow" d="M15 9l-3 3 3 3"/></svg><span class="sbc-text">Collapse</span>';
    btn.addEventListener("click", function () {
      root.classList.add("sb-anim");
      setMini(!root.classList.contains("sb-mini"));
      setTimeout(function () { root.classList.remove("sb-anim"); }, 300);
    });
    sb.appendChild(btn);
    setMini(root.classList.contains("sb-mini"));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
