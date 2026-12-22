/* Admin list searches: the Search button only works when something is typed
   (or when clearing an earlier search), so an empty search never reloads the page. */
(function () {
  "use strict";
  function guard(form) {
    var input = form.querySelector('input[name="q"]');
    var btn = form.querySelector('button[type="submit"], button:not([type])');
    if (!input || !btn) return;
    var had = new URLSearchParams(location.search).get("q") || "";
    function sync() {
      var empty = !input.value.trim();
      var off = empty && !had;
      btn.disabled = off;
      btn.title = off ? "Type a name, email or ID to search" : "";
    }
    input.addEventListener("input", sync);
    form.addEventListener("submit", function (e) {
      if (!input.value.trim() && !had && e.submitter === btn) { e.preventDefault(); input.focus(); }
    });
    sync();
  }
  function all() { document.querySelectorAll('form[data-search-guard]').forEach(guard); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", all); else all();
})();
