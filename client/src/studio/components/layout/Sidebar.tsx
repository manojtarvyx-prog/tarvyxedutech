import { NavLink } from "react-router-dom";
import { PanelLeft, X } from "lucide-react";
import { NAV_SECTIONS } from "../../config/navigation";
import Brand from "./Brand";
import PageLink from "./PageLink";

export default function Sidebar({ collapsed, onToggle, mobileOpen, onClose, active = "" }) {
  return (
    <>
      <div className={`drawer-backdrop ${mobileOpen ? "show" : ""}`} onClick={onClose} aria-hidden />
      <aside className={`sidebar ${mobileOpen ? "open" : ""}`} aria-label="Teacher Portal navigation">
        <div className="brand">
          <NavLink to="/teacher/studio" end className="brand-link" aria-label="Teacher Portal home" onClick={onClose}>
            <Brand compact={collapsed} />
          </NavLink>
          <button className="icon-btn sidebar-close" onClick={onClose} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>
        <div className="studio-tag"><span>Teacher Portal</span></div>

        <nav className="nav">
          {NAV_SECTIONS.map((section) => (
            <div key={section.title} className="nav-section">
              <p className="nav-title">{section.title}</p>
              {section.items.map(({ to, href, label, icon: Icon, end, page }) =>
                href ? (
                  <PageLink key={href + active} aria-current={active === page ? "page" : undefined} href={href} icon={Icon}
                    className={`nav-link${active === page ? " active" : ""}`} title={collapsed ? label : undefined}>
                    <span className="nav-label">{label}</span>
                  </PageLink>
                ) : (
                  <NavLink key={to} to={to} end={end} className="nav-link" title={collapsed ? label : undefined} onClick={onClose}>
                    <Icon size={18} aria-hidden />
                    <span className="nav-label">{label}</span>
                  </NavLink>
                ),
              )}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <button className="nav-link collapse-btn" onClick={onToggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <PanelLeft size={18} aria-hidden />
            <span className="nav-label">Collapse</span>
          </button>
        </div>
      </aside>
    </>
  );
}
