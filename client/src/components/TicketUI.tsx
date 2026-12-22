import React from "react";
import { Icon } from "./Icon";

export function StatusTag({ status }: { status?: string }) {
  const map: Record<string, string> = {
    Open: "tag-coral",
    "In Progress": "tag-blue",
    "Waiting for User": "tag-yellow",
    Resolved: "tag-green",
    Closed: "tag-gray",
  };
  const cls = (status && map[status]) || "tag-gray";
  return <span className={`tag ${cls}`}>{status || ""}</span>;
}

export function PriorityTag({ priority }: { priority?: string }) {
  const map: Record<string, string> = {
    Low: "tag-green",
    Medium: "tag-yellow",
    High: "tag-coral",
  };
  const cls = (priority && map[priority]) || "tag-gray";
  return <span className={`tag ${cls}`}>{priority || ""}</span>;
}

export function EmptyState({ icon = "inbox", title, text }: { icon?: string; title: string; text?: string }) {
  return (
    <div style={{ textAlign: "center", padding: "36px 16px", color: "var(--gray2)" }}>
      <div style={{ opacity: 0.55, marginBottom: 8 }}><Icon name={icon} size={32} /></div>
      <div style={{ fontWeight: 700, color: "var(--white)", marginBottom: 4 }}>{title}</div>
      {text && <div style={{ fontSize: ".85rem" }}>{text}</div>}
    </div>
  );
}
