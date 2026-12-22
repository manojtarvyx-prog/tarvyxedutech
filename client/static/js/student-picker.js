/* Tick-box student picker (templates/_student_picker.html): live search by name,
   ID or email; "n selected" count; selected rows float to the top on load; a form
   with a required picker can't be sent with nothing ticked. */
(function () {
  "use strict";
  function init(box) {
    var q = box.querySelector(".sp-q"), rows = [].slice.call(box.querySelectorAll(".sp-row")),
        count = box.querySelector(".sp-count"), none = box.querySelector(".sp-none"), err = box.querySelector(".sp-err"),
        list = box.querySelector(".sp-list");
    function update() {
      var n = box.querySelectorAll('input[type=checkbox]:checked').length;
      count.textContent = n + " selected";
      rows.forEach(function (r) { r.classList.toggle("is-on", r.querySelector("input").checked); });
      if (n && err) err.hidden = true;
    }
    if (list) rows.filter(function (r) { return r.querySelector("input").checked; }).reverse().forEach(function (r) { list.prepend(r); });
    if (q) q.addEventListener("input", function () {
      var t = q.value.trim().toLowerCase(), shown = 0;
      rows.forEach(function (r) { var hit = !t || r.textContent.toLowerCase().indexOf(t) > -1; r.hidden = !hit; if (hit) shown++; });
      if (none && rows.length) none.hidden = shown > 0;
    });
    if (q) q.addEventListener("keydown", function (e) { if (e.key === "Enter") e.preventDefault(); });
    box.addEventListener("change", update);
    var form = box.closest("form");
    if (form && box.hasAttribute("data-required")) form.addEventListener("submit", function (e) {
      if (!box.querySelector("input[type=checkbox]:checked")) { e.preventDefault(); e.stopImmediatePropagation(); if (err) err.hidden = false; if (q) q.focus(); }
    }, true);
    update();
  }
  function all() { document.querySelectorAll("[data-student-picker]").forEach(init); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", all); else all();
})();
