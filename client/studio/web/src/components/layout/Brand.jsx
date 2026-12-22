/** The TarvyX lockup used across every portal: TMS mark + Edu-Tech mark. */
export default function Brand({ compact = false }) {
  return (
    <span className={`tx-brand ${compact ? "is-compact" : ""}`} role="img" aria-label="Tarvyx Mind Systems · Tarvyx Edu-Tech">
      <span className="tx-unit">
        <img className="tx-mark" src="/static/img/brand/tms-mark.webp" alt="" width="66" height="40" />
        <span className="tx-copy"><b>TARVYX</b><small>MIND SYSTEMS</small></span>
      </span>
      <span className="tx-div" aria-hidden="true" />
      <span className="tx-unit">
        <img className="tx-mark edu" src="/static/img/brand/edutech-mark.webp" alt="" width="45" height="40" />
        <span className="tx-copy"><b>TARVYX</b><small>EDU-TECH</small></span>
      </span>
    </span>
  );
}
