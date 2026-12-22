import { NavLink } from "react-router-dom";
import { MOBILE_TABS } from "../../config/navigation.js";

/** Thumb-friendly tab bar shown on phones only. */
export default function MobileTabs() {
  return (
    <nav className="mobile-tabs" aria-label="Quick navigation">
      {MOBILE_TABS.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className="mobile-tab">
          <Icon size={20} aria-hidden />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
