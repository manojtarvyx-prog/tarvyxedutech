import React from "react";
import { Icon } from "./Icon";
import { avatarSrc } from "@/types/spa";

interface AvatarProps {
  code?: string | null;
  size?: number;
  className?: string;
  avatarIds?: string[];
}

export function Avatar({ code, size = 32, className = "", avatarIds }: AvatarProps) {
  const src = avatarSrc(code, avatarIds);
  if (src) {
    return (
      <img
        className={`avatar-img ${className}`.trim()}
        style={{ width: `${size}px`, height: `${size}px` }}
        src={src}
        loading="lazy"
        decoding="async"
        alt=""
      />
    );
  }
  return (
    <span
      className={`avatar-emoji ${className}`.trim()}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "50%",
        background: "var(--purple-lt)",
        color: "var(--purple)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name="user" size={Math.round(size * 0.55)} />
    </span>
  );
}
