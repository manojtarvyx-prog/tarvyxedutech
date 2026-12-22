/* Attendance forms save a draft in this browser as you mark (statuses + remarks), so
   nothing is lost if the page is closed or the connection drops before "Save".
   The draft is brought back automatically with a short note, and removed once the
   form is sent. Bulk buttons (All Present / All Absent) are drafted too. */
(function () {
  "use strict";
  var PREFIX = "tx-att-draft:";
  function read(k) { try { return JSON.parse(localStorage.getItem(PREFIX + k) || "null"); } catch (e) { return null; } }
  function write(k, v) { try { if (v) localStorage.setItem(PREFIX + k, JSON.stringify(v)); else localStorage.removeItem(PREFIX + k); } catch (e) {} }
  function snapshot(form) {
    var out = {};
    form.querySelectorAll('input[type=radio]:checked, input.sess-input').forEach(function (el) { out[el.name] = el.value; });
    return out;
  }
  function init(form) {
    var key = form.getAttribute("data-att-draft"), base = JSON.stringify(snapshot(form)), d = read(key);
    if (d && d.data && JSON.stringify(d.data) !== base && Date.now() - d.at < 3 * 86400000) {
      Object.keys(d.data).forEach(function (name) {
        var v = d.data[name];
        var radio = form.querySelector('input[type=radio][name="' + name + '"][value="' + v + '"]');
        if (radio) radio.checked = true;
        var text = form.querySelector('input.sess-input[name="' + name + '"]');
        if (text) text.value = v;
      });
      var note = document.createElement("p");
      note.className = "sess-note sess-draft-note";
      note.innerHTML = "Unsaved changes from " + new Date(d.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) +
        " were brought back. Press Save to keep them, or <button type='button' class='link-btn'>discard</button>.";
      form.prepend(note);
      note.querySelector("button").onclick = function () { write(key, null); location.reload(); };
    }
    var t = null;
    function save() {
      clearTimeout(t);
      t = setTimeout(function () {
        var now = snapshot(form);
        write(key, JSON.stringify(now) === base ? null : { at: Date.now(), data: now });
      }, 250);
    }
    form.addEventListener("change", save);
    form.addEventListener("input", save);
    form.addEventListener("click", function (e) { if (e.target.closest(".sess-btn.ghost")) save(); });
    form.addEventListener("submit", function () { write(key, null); });
  }
  function all() { document.querySelectorAll("form[data-att-draft]").forEach(init); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", all); else all();
})();
