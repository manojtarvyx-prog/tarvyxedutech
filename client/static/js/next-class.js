/* "Next class" card (Student dashboard + timetable, Parent pages).
 * Reads the week's slots from [data-next-class], works on the SCHOOL's clock
 * (<meta name="school-tz">), and shows the class that is on now or comes next, with:
 *   - a countdown ("Starts in 25 min", "Tomorrow at 09:00"),
 *   - a Join button that unlocks 10 minutes before the start and stays open until the end
 *     (online classes with a meeting link). Updates every 20 seconds, no reload needed.
 */
(function () {
  "use strict";
  var EARLY = 10;
  var DAYS = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  var NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  var meta = document.querySelector('meta[name="school-tz"]');
  var TZ = (meta && meta.content) || "Asia/Kolkata";

  function now() {
    var p = {};
    new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    return { day: DAYS[p.weekday], mins: (+p.hour % 24) * 60 + +p.minute };
  }
  function hm(t) { var a = String(t || "").split(":"); return a.length < 2 || isNaN(+a[0]) ? null : +a[0] * 60 + +a[1]; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function clock(m) { m = (m + 1440) % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
  function esc(s) { return String(s || "").replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function safe(u) { return /^https?:\/\//i.test(u || "") ? esc(u) : ""; }

  function until(s, n) {
    var st = hm(s.start), en = hm(s.end); if (en === null && st !== null) en = st + 60;
    var d = DAYS[s.day]; if (st === null || !d) return null;
    var diff = (d - n.day + 7) % 7;
    if (diff === 0 && n.mins >= en) diff = 7;
    return diff * 1440 + st - n.mins;
  }
  function label(s, m, n) {
    if (m <= 0) return "Live now";
    if (m < 60) return "Starts in " + m + " min";
    if (m < 6 * 60) { var h = Math.floor(m / 60), r = m % 60; return "Starts in " + h + " h" + (r ? " " + r + " min" : ""); }
    var days = Math.floor((m + n.mins) / 1440);
    return days === 0 ? "Today at " + s.start : days === 1 ? "Tomorrow at " + s.start : NAMES[DAYS[s.day]] + " at " + s.start;
  }

  function render(card) {
    var slots; try { slots = JSON.parse(card.getAttribute("data-next-class") || "[]"); } catch (e) { slots = []; }
    var n = now(), best = null, bm = null;
    slots.forEach(function (s) { var m = until(s, n); if (m !== null && (bm === null || m < bm)) { best = s; bm = m; } });
    var q = function (sel) { return card.querySelector(sel); };
    if (!best) {
      card.classList.add("nx-empty");
      q(".nx-subj").textContent = "No classes on your timetable yet";
      q(".nx-meta").textContent = "Your classes appear here once the school adds them.";
      return;
    }
    var live = bm <= 0, soon = bm <= EARLY;
    card.classList.toggle("nx-live", live);
    card.classList.toggle("nx-soon", soon && !live);
    q(".nx-kicker").textContent = live ? "On now" : "Next class";
    q(".nx-time").innerHTML = esc(best.start) + "<small> – " + esc(best.end) + "</small>";
    q(".nx-count").innerHTML = (live ? '<i class="nx-dot" aria-hidden="true"></i>' : "") + esc(label(best, bm, n));
    q(".nx-subj").textContent = best.subject || best.cls || "Class";
    var bits = [best.cls && best.cls !== best.subject ? best.cls : "", best.teacher ? "with " + best.teacher : "",
                best.online ? "Online" : best.room].filter(Boolean);
    q(".nx-meta").textContent = bits.join(" · ");
    var act = q(".nx-action"), link = safe(best.link), html;
    if (best.online && link) {
      html = soon
        ? '<a class="btn btn-purple nx-join" href="' + link + '" target="_blank" rel="noopener">Join class</a>'
        : '<button class="btn btn-ghost nx-join" type="button" disabled>Join opens at ' + clock(hm(best.start) - EARLY) + "</button>" +
          '<span class="nx-hint">' + EARLY + " minutes before the start</span>";
    } else if (best.online) {
      html = '<span class="nx-hint">Meeting link not added yet</span>';
    } else {
      html = '<span class="nx-hint">In person' + (best.room ? " · " + esc(best.room) : "") + "</span>";
    }
    if (act.getAttribute("data-html") !== html) { act.innerHTML = html; act.setAttribute("data-html", html); }
  }

  function all() { document.querySelectorAll("[data-next-class]").forEach(render); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", all); else all();
  setInterval(all, 20000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) all(); });
})();
