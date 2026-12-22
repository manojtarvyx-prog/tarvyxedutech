import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, Menu, Moon, Search, Sun, LogOut, SlidersHorizontal, UserRound, LifeBuoy, Wallet, ChevronDown } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { api, PORTAL } from "../../services/api";
import { Avatar, Badge } from "../ui/index";
import { relativeDay } from "../../utils/format";
import PageLink from "./PageLink";

/** Closes a popover when clicking or tapping outside it. */
function useOutside(ref, onOutside) {
  useEffect(() => {
    const h = (e) => ref.current && !ref.current.contains(e.target) && onOutside();
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, [ref, onOutside]);
}

function GlobalSearch() {
  const { classes, classById } = useApp();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [students, setStudents] = useState(null);
  const [active, setActive] = useState(0);
  const ref = useRef(null);
  const inputRef = useRef(null);
  const navigate = useNavigate();
  useOutside(ref, () => setOpen(false));

  // Students are only fetched the first time search is used.
  const ensureStudents = () => {
    if (students === null) {
      setStudents([]);
      api.getStudents().then(setStudents).catch(() => setStudents([]));
    }
  };

  useEffect(() => {
    const h = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, []);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (term.length < 2) return [];
    const cls = classes
      .filter((c) => `${c.name} ${c.subject}`.toLowerCase().includes(term))
      .map((c) => ({ id: `c${c.id}`, label: c.name, kind: c.subject, to: `/teacher/studio/classes/${c.id}` }));
    const seen = new Set();
    const st = (students ?? [])
      .filter((s) => `${s.name} ${s.email}`.toLowerCase().includes(term) && !seen.has(s.id) && seen.add(s.id))
      .slice(0, 6)
      .map((s) => ({ id: `s${s.id}`, label: s.name, kind: classById(s.classId)?.name ?? "Student", to: `/teacher/studio/students/${s.id}` }));
    return [...cls, ...st];
  }, [q, classes, students, classById]);

  useEffect(() => {
    setActive(0);
  }, [q]);

  const go = (to) => {
    navigate(to);
    setQ("");
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div className="search" ref={ref}>
      <Search size={16} className="search-icon" aria-hidden />
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          ensureStudents();
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === "Enter" && results[active]) go(results[active].to);
          if (e.key === "Escape") { setOpen(false); e.currentTarget.blur(); }
        }}
        placeholder="Search classes or students…"
        aria-label="Search classes or students"
        role="combobox"
        aria-expanded={open && q.trim().length >= 2}
      />
      <kbd>Ctrl K</kbd>
      {open && q.trim().length >= 2 && (
        <div className="popover search-results" role="listbox">
          {students === null || (students.length === 0 && results.length === 0 && q.length < 2) ? null : results.length ? (
            results.map((r, i) => (
              <button key={r.id} role="option" aria-selected={i === active} className={`popover-item ${i === active ? "is-active" : ""}`} onClick={() => go(r.to)}>
                <span>{r.label}</span>
                <small className="muted">{r.kind}</small>
              </button>
            ))
          ) : (
            <p className="popover-empty muted">No matches for “{q}”</p>
          )}
        </div>
      )}
    </div>
  );
}

const SEEN_KEY = "tarvyx_studio_seen_notice";

export default function Topbar({ onMenu }) {
  const { teacher, theme, toggleTheme, announcements } = useApp();
  const [menu, setMenu] = useState(null); // "notifications" | "profile" | null
  const [seen, setSeen] = useState(() => {
    try {
      return Number(localStorage.getItem(SEEN_KEY) || 0);
    } catch {
      return 0;
    }
  });
  const ref = useRef(null);
  useOutside(ref, () => setMenu(null));
  const newest = announcements[0]?.id ?? 0;
  const unread = announcements.filter((n) => n.id > seen).length;

  const openNotes = () => {
    setMenu(menu === "notifications" ? null : "notifications");
    if (newest > seen) {
      setSeen(newest);
      try {
        localStorage.setItem(SEEN_KEY, String(newest));
      } catch {
        /* ignore */
      }
    }
  };

  return (
    <header className="topbar">
      <button className="icon-btn menu-btn" onClick={onMenu} aria-label="Open menu">
        <Menu size={20} />
      </button>
      <GlobalSearch />

      <div className="topbar-actions" ref={ref}>
        <button className="icon-btn" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title="Light / dark">
          {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <div className="relative">
          <button className="icon-btn" onClick={openNotes} aria-label={`Announcements${unread ? ` (${unread} new)` : ""}`}>
            <Bell size={18} />
            {unread > 0 && <span className="dot" />}
          </button>
          {menu === "notifications" && (
            <div className="popover popover-right notes">
              <p className="popover-title">Announcements</p>
              {announcements.length === 0 && <p className="popover-empty muted">No announcements yet.</p>}
              {announcements.map((n) => (
                <div key={n.id} className="note">
                  <strong>{n.title} {n.priority === "high" && <Badge tone="danger">Important</Badge>}</strong>
                  <p className="muted">{n.body}</p>
                  {n.date && <small className="muted">{relativeDay(n.date)}</small>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="relative">
          <button className={`profile-btn ${menu === "profile" ? "is-open" : ""}`} onClick={() => setMenu(menu === "profile" ? null : "profile")}
            aria-label="Your account" aria-haspopup="menu" aria-expanded={menu === "profile"}>
            <Avatar name={teacher?.name ?? "T"} size={34} />
            <span className="profile-text">
              <strong>{teacher?.name ?? "…"}</strong>
              <small>{teacher?.role}</small>
            </span>
            <ChevronDown size={16} className="profile-chev" aria-hidden />
          </button>
          {menu === "profile" && (
            <div className="popover popover-right account-pop" role="menu" aria-label="Your account">
              <div className="account-head">
                <Avatar name={teacher?.name ?? "T"} size={44} />
                <span className="account-who">
                  <strong>{teacher?.name}</strong>
                  <small className="muted">{teacher?.role}</small>
                  {teacher?.email && <small className="muted" title={teacher.email}>{teacher.email}</small>}
                </span>
              </div>
              <div className="account-items">
                <PageLink href={PORTAL.profile} icon={UserRound} iconSize={16} className="popover-item" role="menuitem">My profile</PageLink>
                <Link to="/teacher/studio/settings" className="popover-item" role="menuitem" onClick={() => setMenu(null)}>
                  <SlidersHorizontal size={16} /> Preferences
                </Link>
                <PageLink href={PORTAL.analytics} icon={Wallet} iconSize={16} className="popover-item" role="menuitem">Payslips & my attendance</PageLink>
                <PageLink href={PORTAL.helpdesk} icon={LifeBuoy} iconSize={16} className="popover-item" role="menuitem">Help Desk</PageLink>
              </div>
              <div className="account-sep" role="separator" />
              <PageLink href={PORTAL.logout} icon={LogOut} iconSize={16} className="popover-item danger" role="menuitem">Log out</PageLink>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
