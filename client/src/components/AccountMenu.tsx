import React, { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

export interface AccountMenuItem {
  href: string;
  label: string;
  icon: string;
}

interface AccountMenuProps {
  id: string;
  name: string;
  role: string;
  email?: string;
  items: AccountMenuItem[];
  logoutHref: string;
  place?: "top" | "side";
  photo?: React.ReactNode;
}

function getInitials(name: string): string {
  const parts = (name || "?").trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "?";
}

export function AccountMenu({
  id,
  name,
  role,
  email,
  items,
  logoutHref,
  place = "top",
  photo,
}: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  const placeMenu = useCallback(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const gap = 8;
    const pad = 10;
    const w = Math.min(300, window.innerWidth - pad * 2);

    if (place === "side") {
      const left = Math.min(Math.max(pad, r.left), window.innerWidth - w - pad);
      setMenuStyle({
        width: w,
        left,
        top: "auto",
        right: "auto",
        bottom: Math.max(pad, window.innerHeight - r.top + gap),
      });
    } else {
      let right = Math.max(pad, window.innerWidth - r.right);
      if (window.innerWidth - right - w < pad) right = window.innerWidth - w - pad;
      setMenuStyle({
        width: w,
        right,
        left: "auto",
        bottom: "auto",
        top: r.bottom + gap,
      });
    }
  }, [place]);

  useEffect(() => {
    if (!open) return;
    placeMenu();
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    const onReposition = () => placeMenu();
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open, placeMenu]);

  const firstName = (name || "").split(" ")[0];
  const avatarContent = photo || getInitials(name);

  return (
    <div className={`acct acct--${place}${open ? " is-open" : ""}`} data-acct ref={rootRef}>
      <button
        ref={btnRef}
        type="button"
        className={`acct-trigger ${place === "side" ? "sb-profile" : "acct-top-btn"}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        title="Your account"
        onClick={() => setOpen((o) => !o)}
      >
        <span className={place === "side" ? "sb-avatar" : "acct-av"}>{avatarContent}</span>
        {place === "side" ? (
          <span className="sb-profile-info">
            <span className="sb-profile-name">{name}</span>
            <span className="sb-profile-role">{role}</span>
          </span>
        ) : (
          <span className="acct-nm">{firstName}</span>
        )}
        <span className="acct-chev" aria-hidden="true">
          <Icon name="chevron-down" size={place === "side" ? 16 : 14} />
        </span>
      </button>

      <div
        className={`acct-menu${open ? " on" : ""}`}
        id={id}
        role="menu"
        aria-label="Your account"
        hidden={!open}
        style={menuStyle}
      >
        <div className="acct-head">
          <span className="acct-av acct-av--lg">{avatarContent}</span>
          <span className="acct-who">
            <b>{name}</b>
            <small>{role}</small>
            {email && (
              <small className="acct-email" title={email}>
                {email}
              </small>
            )}
          </span>
        </div>
        <div className="acct-items">
          {items.map((item) => (
            <a key={item.href + item.label} role="menuitem" href={item.href} onClick={() => setOpen(false)}>
              <Icon name={item.icon} size={17} />
              <span>{item.label}</span>
            </a>
          ))}
        </div>
        <div className="acct-sep" role="separator" />
        <a role="menuitem" className="acct-out" href={logoutHref} data-no-spa>
          <Icon name="logout" size={17} />
          <span>Log out</span>
        </a>
      </div>
    </div>
  );
}
