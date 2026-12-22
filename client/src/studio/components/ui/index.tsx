/**
 * Small, reusable UI pieces. Every page is built from these so the look
 * stays consistent.
 */
import { Component, useEffect, useRef, useState } from "react";
import { X, AlertCircle } from "lucide-react";
import { initials } from "../../utils/format";

export function PageHeader({ title, subtitle, actions }: { title?: any; subtitle?: any; actions?: any }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Card({ title, action, children, className = "", padded = true }: { title?: any; action?: any; children?: any; className?: string; padded?: boolean }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {action}
        </div>
      )}
      <div className={padded ? "card-body" : ""}>{children}</div>
    </section>
  );
}

export function StatCard({ icon: Icon, label, value, hint, tone = "brand" }: { icon?: any; label?: any; value?: any; hint?: any; tone?: string }) {
  return (
    <div className="stat">
      <span className={`stat-icon tone-${tone}`}>
        <Icon size={20} aria-hidden />
      </span>
      <div>
        <p className="stat-label">{label}</p>
        <p className="stat-value">{value}</p>
        {hint && <p className="stat-hint">{hint}</p>}
      </div>
    </div>
  );
}

export function Badge({ tone = "neutral", children }: { tone?: string; children?: any }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Progress({ value, tone }: { value?: any; tone?: any }) {
  if (value == null) return <div className="progress is-empty" aria-label="No data yet" />;
  const t = tone ?? (value >= 85 ? "success" : value >= 65 ? "warning" : "danger");
  return (
    <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <span className={`progress-fill bg-${t}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/** "82%" or a dash when there is no data yet. */
export function Pct({ value, className = "small" }) {
  return <span className={className}>{value == null ? "—" : `${value}%`}</span>;
}

/** Progress bar + its number, the most common metric layout. */
export function Metric({ value, tone }: { value?: any; tone?: any }) {
  return (
    <div className="mini-progress">
      <Progress value={value} tone={tone} />
      <Pct value={value} />
    </div>
  );
}

export function Avatar({ name, color, size = 36 }: { name?: any; color?: any; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38, background: color }} aria-hidden>
      {initials(name)}
    </span>
  );
}

/** Spinning ring + what is happening. If it takes longer, it says so (like a person would). */
export function Spinner({ label = "Loading…" }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const a = setTimeout(() => setStep(1), 4000);
    const b = setTimeout(() => setStep(2), 10000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);
  const sub = step === 1 ? "Still working on it…" : step === 2 ? "Slow connection? Almost there…" : "";
  return (
    <div className="spinner-wrap" role="status" aria-live="polite">
      <span className="spinner" aria-hidden />
      <span className="spinner-text">
        <span>{label}</span>
        {sub && <small className="muted">{sub}</small>}
      </span>
    </div>
  );
}

/** Ring for inside a button while it works: <Busy on={saving} label="Saving…">Save</Busy> */
export function Busy({ on, label, children }: { on?: any; label?: any; children?: any }) {
  return on ? (
    <>
      <span className="btn-spin" aria-hidden /> {label}
    </>
  ) : (
    children
  );
}

export function Skeleton({ height = 16, width = "100%", style }: { height?: number | string; width?: number | string; style?: any }) {
  return <span className="skeleton" style={{ height, width, ...style }} />;
}

export function EmptyState({ icon: Icon, title, text, action }: { icon?: any; title?: any; text?: any; action?: any }) {
  return (
    <div className="empty">
      {Icon && <Icon size={36} strokeWidth={1.5} aria-hidden />}
      <h3>{title}</h3>
      {text && <p className="muted">{text}</p>}
      {action}
    </div>
  );
}

export function ErrorNotice({ error, onRetry }: { error?: any; onRetry?: any }) {
  return (
    <div className="error-notice" role="alert">
      <AlertCircle size={18} aria-hidden />
      <span>{error?.message || "Something went wrong."}</span>
      {onRetry && (
        <button className="btn btn-ghost btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Modal({ open, title, onClose, children, footer, width = 520, wide = false }: { open?: any; title?: any; onClose?: any; children?: any; footer?: any; width?: number; wide?: boolean }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    ref.current?.querySelector("input, select, textarea, button:not(.icon-btn)")?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} style={{ maxWidth: wide ? 860 : width }} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          className={value === o.value ? "active" : ""}
          onClick={() => onChange(o.value)}
        >
          {o.label}
          {o.count != null && <span className="seg-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export class ErrorBoundary extends Component<{ children?: any }, { error: any }> {
  state: { error: any } = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error("[Tarvyx] UI error:", error, info);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page">
        <EmptyState
          icon={AlertCircle}
          title="This page ran into a problem"
          text={this.state.error.message}
          action={
            <button className="btn btn-primary" onClick={() => this.setState({ error: null })}>
              Reload page
            </button>
          }
        />
      </div>
    );
  }
}
