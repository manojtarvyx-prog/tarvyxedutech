import { useEffect, useState } from "react";

/**
 * A link to a page outside this app (served by the TarvyX app). When clicked, its icon
 * turns into a spinning ring right there until the next page opens, so the teacher sees
 * exactly what is loading. Resets if the browser's Back button brings this page back.
 */
export default function PageLink({ href, icon: Icon, iconSize = 18, className = "", children, ...rest }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const reset = () => setBusy(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  const onClick = (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    setBusy(true);
    setTimeout(() => setBusy(false), 30000);
  };
  return (
    <a href={href} className={className} onClick={onClick} aria-busy={busy || undefined} {...rest}>
      {busy ? <span className="link-spin" style={{ width: iconSize, height: iconSize }} aria-hidden /> : Icon ? <Icon size={iconSize} aria-hidden /> : null}
      {children}
    </a>
  );
}
