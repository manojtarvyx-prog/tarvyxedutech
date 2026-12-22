import { useEffect, useState } from "react";
import { Video, MapPin, Clock, ExternalLink } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { schoolNow, joinInfo, startsIn, EARLY_JOIN_MIN } from "../utils/format.js";

/** Re-renders every 20 s so "starts in" and the Join button stay correct without a reload. */
export function useSchoolClock(every = 20000) {
  const [now, setNow] = useState(() => schoolNow());
  useEffect(() => {
    const id = setInterval(() => setNow(schoolNow()), every);
    return () => clearInterval(id);
  }, [every]);
  return now;
}

/** The class that is on now, or the next one this week, with a Join button that
 *  opens 10 minutes before the start (and stays open until the class ends). */
export default function NextClass({ periods }) {
  const { classById } = useApp();
  const now = useSchoolClock();
  if (!periods?.length) return null;
  const ranked = periods
    .map((p) => ({ p, j: joinInfo(p, now) }))
    .filter((x) => x.j.minutes != null)
    .sort((a, b) => a.j.minutes - b.j.minutes);
  if (!ranked.length) return null;
  const { p, j } = ranked[0];
  const cls = classById(p.classId);
  const label = startsIn(p, j.minutes);

  return (
    <section className={`next-class ${j.state}`} aria-live="polite">
      <div className="next-class-when">
        <span className="next-class-kicker">{j.state === "live" ? "On now" : "Next class"}</span>
        <strong className="next-class-time">{p.start}<small> – {p.end}</small></strong>
        <span className={`next-class-count ${j.state}`}>{j.state === "live" && <i className="live-dot" aria-hidden />}{label}</span>
      </div>
      <div className="next-class-what">
        <strong>{p.subject || cls?.subject}</strong>
        <span className="muted">
          {cls?.name ?? p.className}
          {p.who && !p.who.startsWith("Group") && p.who !== cls?.name ? ` · ${p.who}` : ""}
        </span>
        <span className="muted small">{p.online ? <Video size={13} /> : <MapPin size={13} />} {p.online ? "Online class" : p.room || "Room not set"}</span>
      </div>
      <div className="next-class-action">
        {p.online ? (
          p.meetingLink ? (
            j.joinable ? (
              <a className="btn btn-accent" href={p.meetingLink} target="_blank" rel="noopener noreferrer"><Video size={16} /> Join class <ExternalLink size={14} /></a>
            ) : (
              <>
                <button className="btn btn-ghost" disabled aria-disabled="true"><Clock size={16} /> Join opens at {j.opensAt}</button>
                <span className="muted small">{EARLY_JOIN_MIN} minutes before the start</span>
              </>
            )
          ) : (
            <span className="muted small">No meeting link yet. Ask the admin to add it in the timetable.</span>
          )
        ) : (
          <span className="muted small">In person{p.room ? ` · ${p.room}` : ""}</span>
        )}
      </div>
    </section>
  );
}
