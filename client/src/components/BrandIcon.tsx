import React, { useState } from "react";
import { Icon } from "./Icon";

interface BrandIconProps {
  name: string;
  size?: number;
  className?: string;
  folder?: string;
  file?: string;
  tone?: string;
}

export function BrandIcon({
  name,
  size = 44,
  className = "",
  folder = "dashboard-icons",
  file,
  tone = "",
}: BrandIconProps) {
  const [failed, setFailed] = useState(false);
  const rel = `${folder}/${file || `${name}.png`}`;
  const imgSize = Math.round(size * 0.74);

  if (failed) {
    return (
      <span className={`ic-tile ${tone} ${className}`.trim()} style={{ ["--tile" as any]: `${size}px` }}>
        <Icon name={name} size={Math.floor(size / 2)} />
      </span>
    );
  }

  return (
    <span className={`ic-tile brand-tile ${tone} ${className}`.trim()} style={{ ["--tile" as any]: `${size}px` }}>
      <img
        src={`/static/img/${rel}`}
        alt=""
        width={imgSize}
        height={imgSize}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    </span>
  );
}
