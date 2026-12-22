import React from "react";

interface BrandProps {
  size?: "sm" | "md" | "lg";
  tone?: "auto" | "light";
}

export function Brand({ size = "md", tone = "auto" }: BrandProps) {
  return (
    <span className={`tx-brand tx-brand--${size} tx-brand--${tone}`} role="img" aria-label="Tarvyx Mind Systems · Tarvyx Edu-Tech">
      <span className="tx-unit">
        <img className="tx-mark tx-mark--tms" src="/static/img/brand/tms-mark.webp" alt="" width={66} height={40} />
        <span className="tx-copy tx-copy--tms">
          <b>TARVYX</b>
          <small>MIND SYSTEMS</small>
          <em>— A TMS GROUP —</em>
        </span>
      </span>
      <span className="tx-div" aria-hidden="true" />
      <span className="tx-unit">
        <img className="tx-mark tx-mark--edu" src="/static/img/brand/edutech-mark.webp" alt="" width={45} height={40} />
        <span className="tx-copy tx-copy--edu">
          <b>TARVYX</b>
          <small>EDU-TECH</small>
        </span>
      </span>
    </span>
  );
}
