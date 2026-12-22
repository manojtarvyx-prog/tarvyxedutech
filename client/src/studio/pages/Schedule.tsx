import { Link } from "react-router-dom";
import { MapPin, Video } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api } from "../services/api";
import { useAsync } from "../hooks/useAsync";
import { PageHeader, Card, Skeleton, ErrorNotice, EmptyState } from "../components/ui/index";
import NextClass, { useSchoolClock } from "../components/NextClass";
import { joinInfo } from "../utils/format";
import { periodStatus, schoolDay, awayFromSchool, getSchoolTz } from "../utils/format";
import { CalendarDays } from "lucide-react";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const mins = (t) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

export default function Schedule() {
  const { classById } = useApp();
  const { data, loading, error, reload } = useAsync(() => api.getSchedule());
  const clock = useSchoolClock();
  const today = schoolDay();
  const periods = data ?? [];
  // Show Sunday only if something is scheduled on it.
  const days = periods.some((p) => p.day === 7) ? DAYS : DAYS.slice(0, 6);
  const weeklyMinutes = periods.reduce((sum, p) => sum + Math.max(0, mins(p.end) - mins(p.start)), 0);

  return (
    <div className="page">
      <PageHeader
        title="Weekly timetable"
        subtitle={data ? `${periods.length} class${periods.length === 1 ? "" : "es"} a week · ${Math.round(weeklyMinutes / 6) / 10} teaching hours` : "Your timetable"}
      />
      {awayFromSchool() && (
        <p className="tt-note">Times are school time ({getSchoolTz().replace("_", " ")}). You're in a different time zone, so “today” and “now” follow the school's clock.</p>
      )}
      {error && <ErrorNotice error={error} onRetry={reload} />}
      {!loading && <NextClass periods={periods} />}

      <Card padded={false}>
        {loading ? <div className="card-body"><Skeleton height={360} /></div> : periods.length === 0 ? (
          <EmptyState icon={CalendarDays} title="No classes on your timetable yet" text="An admin sets the timetable in the Admin Console." />
        ) : (
          <div className="week" style={{ "--days": days.length } as React.CSSProperties}>
            {days.map((label, i) => {
              const dayNo = i + 1;
              const list = periods.filter((p) => p.day === dayNo).sort((a, b) => a.start.localeCompare(b.start));
              return (
                <div key={label} className={`week-col ${dayNo === today ? "today" : ""}`}>
                  <div className="week-head">
                    {label}
                    {dayNo === today && <span className="today-pill">Today</span>}
                  </div>
                  {list.length === 0 && <p className="muted small week-empty">Free</p>}
                  {list.map((p) => {
                    const cls = classById(p.classId);
                    const live = dayNo === today && periodStatus(p.start, p.end) === "live";
                    const j = joinInfo(p, clock);
                    return (
                      <div key={p.id}>
                      <Link to={`/teacher/studio/classes/${p.classId}`} className={`period ${live ? "live" : ""}`} style={{ "--accent": cls?.color } as React.CSSProperties}>
                        <span className="period-time">{p.start} – {p.end}</span>
                        <strong>{p.subject || cls?.subject}</strong>
                        <span className="small">{cls?.name ?? p.className}</span>
                        {p.who && !p.who.startsWith("Group") && p.who !== cls?.name && <span className="small muted clamp-1">{p.who}</span>}
                        <span className="muted small">{p.online ? <Video size={11} /> : <MapPin size={11} />} {p.room || "—"}</span>
                      </Link>
                      {j.joinable && j.minutes < 1440 && (
                        <div className="period-join"><a className="btn btn-accent btn-sm" href={p.meetingLink} target="_blank" rel="noopener noreferrer"><Video size={13} /> Join</a></div>
                      )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
