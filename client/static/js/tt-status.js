/* Live class status for every timetable (Student, Teacher, Admin, Parent).
 *
 * Class times are the SCHOOL's times (e.g. India, IST): <meta name="school-tz">.
 * Everything here is worked out on the school's clock, not the visitor's, so a student
 * in the USA sees "Live now" and can press Join at exactly the right moment.
 *
 * Any element with class "tt-slot" and data-day / data-start / data-end gets:
 *   st-running  (green)  - today (school time), between start and end
 *   st-upcoming (yellow) - today before start, or later this week
 *   st-ended    (red)    - today after end, or earlier this week
 * Its ".st-label" child (if any) gets a matching text label, and any ".tt-join"
 * link inside only works while the class is on (from 10 minutes before start
 * until it ends); on every other day/time it stays frozen.
 *
 * Visitors whose own time zone is different (e.g. USA) also get their local day and
 * time under each class ("Your time: Sun 7:00 PM EST") and one short note explaining it.
 * Recomputed every 30 seconds so colours change on their own.
 */
(function () {
  const DAY_INDEX = {Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6};
  const LABEL = {running: '● Live now', upcoming: 'Upcoming', ended: 'Ended'};
  const EARLY_JOIN_MIN = 10;
  const meta = document.querySelector('meta[name="school-tz"]');
  const SCHOOL_TZ = (meta && meta.content) || 'Asia/Kolkata';
  const LOCAL_TZ = (Intl.DateTimeFormat().resolvedOptions().timeZone) || SCHOOL_TZ;

  function toMinutes(t) {
    const p = (t || '').split(':');
    return p.length < 2 || isNaN(+p[0]) ? null : (+p[0]) * 60 + (+p[1]);
  }

  // Wall-clock parts of `date` in time zone `tz`.
  function partsIn(date, tz) {
    const out = {};
    new Intl.DateTimeFormat('en-GB', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'})
      .formatToParts(date).forEach(p => { out[p.type] = p.value; });
    return out;
  }
  // Minutes the zone is ahead of UTC at that moment (IST = +330).
  function offsetMin(date, tz) {
    const p = partsIn(date, tz);
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
    return Math.round((asUtc - Math.floor(date.getTime() / 60000) * 60000) / 60000);
  }
  // The real moment for a school wall time (y-m-d hh:mm in SCHOOL_TZ).
  function schoolMoment(y, m, d, mins) {
    const guess = new Date(Date.UTC(y, m - 1, d, 0, mins));
    return new Date(guess.getTime() - offsetMin(guess, SCHOOL_TZ) * 60000);
  }
  function schoolNow(now) {
    const p = partsIn(now, SCHOOL_TZ);
    return {dayIdx: DAY_INDEX[p.weekday], mins: (+p.hour % 24) * 60 + (+p.minute), y: +p.year, m: +p.month, d: +p.day};
  }

  function status(day, start, end, now) {
    const sn = schoolNow(now);
    const today = sn.dayIdx, d = DAY_INDEX[day];
    const s = toMinutes(start), e0 = toMinutes(end);
    const e = e0 === null ? (s === null ? null : s + 60) : e0;
    const mins = sn.mins;
    if (d === undefined || s === null) return {st: 'upcoming', joinable: false};
    if (d < today) return {st: 'ended', joinable: false};
    if (d > today) return {st: 'upcoming', joinable: false};
    if (mins < s) return {st: 'upcoming', joinable: mins >= s - EARLY_JOIN_MIN};
    if (mins < e) return {st: 'running', joinable: true};
    return {st: 'ended', joinable: false};
  }

  // ── Local time for visitors in another time zone ──────────────────────────
  const differentZone = (function () {
    const now = new Date();
    return offsetMin(now, SCHOOL_TZ) !== offsetMin(now, LOCAL_TZ);
  })();
  function zoneName(tz, style) {
    try {
      const p = new Intl.DateTimeFormat('en-US', {timeZone: tz, timeZoneName: style}).formatToParts(new Date());
      return (p.find(x => x.type === 'timeZoneName') || {}).value || tz;
    } catch (e) { return tz; }
  }
  function slotMoment(el, now) {
    const s = toMinutes(el.dataset.start);
    if (s === null) return null;
    let y, m, d;
    if (/^\d{4}-\d{2}-\d{2}$/.test(el.dataset.date || '')) {
      [y, m, d] = el.dataset.date.split('-').map(Number);
    } else {
      // this week's date for that weekday, on the school calendar
      const sn = schoolNow(now), target = DAY_INDEX[el.dataset.day];
      if (target === undefined) return null;
      const base = new Date(Date.UTC(sn.y, sn.m - 1, sn.d + (target - sn.dayIdx)));
      y = base.getUTCFullYear(); m = base.getUTCMonth() + 1; d = base.getUTCDate();
    }
    return schoolMoment(y, m, d, s);
  }
  function localLabel(el, now) {
    const at = slotMoment(el, now);
    if (!at) return '';
    const e = toMinutes(el.dataset.end), s = toMinutes(el.dataset.start);
    const end = e !== null && s !== null ? new Date(at.getTime() + (e - s) * 60000) : null;
    const fmt = new Intl.DateTimeFormat(undefined, {weekday: 'short', hour: 'numeric', minute: '2-digit'});
    const t = new Intl.DateTimeFormat(undefined, {hour: 'numeric', minute: '2-digit'});
    return 'Your time: ' + fmt.format(at) + (end ? '–' + t.format(end) : '') + ' ' + zoneName(LOCAL_TZ, 'short');
  }
  function addLocalTimes(now) {
    if (!differentZone) return;
    document.querySelectorAll('.tt-slot, tr.st-ended[data-start], tr.st-upcoming[data-start]').forEach(el => {
      const text = localLabel(el, now);
      if (!text) return;
      let box = el.querySelector('.tt-local');
      if (!box) {
        box = document.createElement('div');
        box.className = 'tt-local';
        const anchor = el.querySelector('.wk-time, .session-time, td:first-child, .s-sub') || el;
        if (anchor === el) el.appendChild(box); else anchor.appendChild(box);
      }
      box.textContent = text;
    });
    if (!document.querySelector('.tt-zone-note')) {
      const first = document.querySelector('.tt-legend, .wk-grid, .dc-table, .tt-slot');
      if (first) {
        const note = document.createElement('p');
        note.className = 'tt-zone-note';
        note.textContent = 'Class times are school time (' + zoneName(SCHOOL_TZ, 'long') + '). ' +
          'Your own time (' + zoneName(LOCAL_TZ, 'long') + ') is shown under each class. Join opens at the right moment for you.';
        (first.closest('.dc-table') ? first.closest('div') : first).before(note);
      }
    }
  }

  // A student's own timetable says what really happened once a class is over.
  const ATT_LABEL = {present: '✅ Attended', late: '✅ Attended (late)', absent: '❌ Absent', cancelled: '🚫 Cancelled'};

  function refresh() {
    const now = new Date();
    document.querySelectorAll('.tt-slot').forEach(el => {
      let r = status(el.dataset.day, el.dataset.start, el.dataset.end, now);
      let label = LABEL[r.st], why = '';
      const att = el.dataset.att || '';
      if (el.dataset.before !== undefined) {
        // Before the student joined this course: locked, never "completed".
        r = {st: 'locked', joinable: false};
        label = '🔒 Not joined yet';
        why = el.dataset.before ? `Classes start from ${el.dataset.before}` : 'Not enrolled on this day';
        el.title = why;
      } else if (att === 'cancelled') {
        r = {st: 'ended', joinable: false};
        label = ATT_LABEL.cancelled; why = 'This class was cancelled';
      } else if (r.st === 'ended' && el.dataset.trackAtt) {
        label = ATT_LABEL[att] || '⏳ Ended · not marked yet';
      }
      el.classList.remove('st-running', 'st-upcoming', 'st-ended', 'st-locked');
      el.classList.add('st-' + r.st);
      const lbl = el.querySelector('.st-label');
      if (lbl) lbl.textContent = label;
      el.querySelectorAll('.tt-join').forEach(j => {
        j.classList.toggle('tt-join-locked', !r.joinable);
        j.setAttribute('aria-disabled', String(!r.joinable));
        j.title = r.joinable ? 'Join the class' : (why ||
          (r.st === 'ended' ? 'This class has finished' : `Opens ${EARLY_JOIN_MIN} min before the class starts`));
      });
    });
    addLocalTimes(now);
  }

  // Frozen Join links must not navigate.
  document.addEventListener('click', e => {
    const j = e.target.closest('.tt-join-locked');
    if (j) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  window.ttStatus = {status, refresh, schoolTz: SCHOOL_TZ, schoolNow};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh);
  else refresh();
  setInterval(refresh, 30000);
})();
