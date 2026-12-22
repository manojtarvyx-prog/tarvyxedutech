import React, { useEffect, useRef } from "react";
import { Brand } from "@/components/Brand";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/context/ThemeContext";
import { useBodyClass, usePageTitle, useStylesheets } from "@/hooks/usePortalHead";

export type MascotKind = "student" | "teacher" | "parent" | "admin";

const PLATES: Record<MascotKind, [string, string, string]> = {
  student: ["graduation", "Student Portal", "Learn · Practise · Grow"],
  teacher: ["presentation", "Teacher Portal", "Teach · Assess · Mentor"],
  parent: ["users-round", "Parent Portal", "Follow · Support · Celebrate"],
  admin: ["shield", "Admin Console", "Manage · Secure · Report"],
};

interface AuthLayoutProps {
  title: string;
  mascotKind?: MascotKind;
  assetV?: string;
  pitch?: React.ReactNode;
  points?: React.ReactNode;
  children: React.ReactNode;
}

export function AuthLayout({
  title,
  mascotKind = "student",
  assetV = "3.20.1",
  pitch,
  points,
  children,
}: AuthLayoutProps) {
  const { toggleTheme } = useTheme();
  const mascotRef = useRef<HTMLDivElement>(null);

  usePageTitle(`${title} · TarvyX`);
  useBodyClass("auth-body");
  useStylesheets([
    `/static/css/tokens.css?v=${assetV}`,
    `/static/css/theme.css?v=${assetV}`,
  ]);

  useEffect(() => {
    const el = mascotRef.current;
    if (!el) return;
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !window.matchMedia("(pointer: fine)").matches
    ) {
      return;
    }
    let raf = 0;
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    const loop = () => {
      cx += (tx - cx) * 0.08;
      cy += (ty - cy) * 0.08;
      el.style.setProperty("--rx", `${(cy * -7).toFixed(2)}deg`);
      el.style.setProperty("--ry", `${(cx * 9).toFixed(2)}deg`);
      el.style.setProperty("--px", `${(cx * -14).toFixed(1)}px`);
      el.style.setProperty("--py", `${(cy * -10).toFixed(1)}px`);
      raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.001 ? requestAnimationFrame(loop) : 0;
    };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 1.6)));
      ty = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height * 1.6)));
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const onLeave = () => {
      tx = 0;
      ty = 0;
      if (!raf) raf = requestAnimationFrame(loop);
    };
    document.addEventListener("pointermove", onMove);
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const plate = PLATES[mascotKind] || PLATES.student;

  return (
    <>
      <button
        className="icon-btn auth-theme"
        type="button"
        onClick={toggleTheme}
        aria-label="Switch light or dark mode"
        title="Light / dark mode"
      >
        <Icon name="moon" size={18} className="theme-ic-moon" />
        <Icon name="sun" size={18} className="theme-ic-sun" />
      </button>
      <div className="auth-wrap">
        <aside className="auth-aside" aria-hidden="true">
          <div className="auth-brand">
            <Brand size="lg" tone="light" />
          </div>
          <div>
            <div className="auth-stage">
              <div className="auth-pitch">
                {pitch || (
                  <>
                    <h2>
                      Learn AI with your <em>personal mentor.</em>
                    </h2>
                    <p>
                      Classes, homework, projects and progress in one place — for students, teachers and parents.
                    </p>
                  </>
                )}
              </div>
              <div className={`auth-mascot m-${mascotKind}`} data-tilt ref={mascotRef}>
                <div className="m-fx" aria-hidden="true">
                  <span className="m-halo" />
                  <span className="m-halo h2" />
                </div>
                <span className="m-shadow" />
                <div className="m-body">
                  <div className="m-fig">
                    <img src="/static/img/login-fox-mascot.png" alt="" width={250} height={250} />
                    <span className="m-sheen" />
                  </div>
                </div>
                <div className="m-plate">
                  <span className="ic-tile">
                    <Icon name={plate[0]} size={16} />
                  </span>
                  <span>
                    <b>{plate[1]}</b>
                    <small>{plate[2]}</small>
                  </span>
                </div>
              </div>
            </div>
            <ul className="auth-points">
              {points || (
                <>
                  <li>
                    <span className="ic-tile"><Icon name="graduation" size={17} /></span>
                    <span><b>Guided learning</b>Python, data science, ML and generative AI.</span>
                  </li>
                  <li>
                    <span className="ic-tile"><Icon name="progress" size={17} /></span>
                    <span><b>Clear progress</b>Attendance, homework and results, live.</span>
                  </li>
                  <li>
                    <span className="ic-tile"><Icon name="shield" size={17} /></span>
                    <span><b>Private &amp; secure</b>Verified sign-in, encrypted passwords.</span>
                  </li>
                </>
              )}
            </ul>
          </div>
          <div className="auth-foot">© 2026 TarvyX Edutech · TMS Group</div>
        </aside>

        <main className="auth-main">
          <div className="auth-card">
            <div className="auth-brand auth-mobile-brand">
              <Brand size="md" />
              <span className={`mini-fox m-${mascotKind}`} aria-hidden="true">
                <div className="m-fig">
                  <img src="/static/img/login-fox-mascot.png" alt="" width={250} height={250} />
                  <span className="m-sheen" />
                </div>
              </span>
            </div>
            {children}
          </div>
        </main>
      </div>
    </>
  );
}
