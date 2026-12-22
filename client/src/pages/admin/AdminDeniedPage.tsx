import React from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

export function AdminDeniedPage({ payload }: { payload: SpaPayload }) {
  const ctx = payload.context || {};
  const areaLabel = ctx.area_label as string | undefined;
  const reason = (ctx.reason || "") as string;

  return (
    <AdminLayout title="No access" page="denied" context={ctx} assetV={payload.globals?.asset_v}>
      <div className="denied-wrap">
        <div className="denied-card">
          <div className="denied-ic"><Icon name="change-password" size={34} /></div>
          <h1>No access{areaLabel ? ` to ${areaLabel}` : ""}</h1>
          <p>{reason}</p>
          <p className="denied-sub">
            Your permissions are set by the Master Admins (Manoj Kumar and Sahera Tazeen). Ask one of them if you need access.
          </p>
          <div className="denied-actions">
            <a className="btn btn-primary" href="/admin">Back to dashboard</a>
            <a
              className="btn btn-ghost"
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                window.history.back();
              }}
            >
              Go back
            </a>
          </div>
        </div>
      </div>
      <style>{`
  .denied-wrap{display:flex;justify-content:center;padding:48px 12px;}
  .denied-card{max-width:480px;width:100%;text-align:center;background:var(--card);border:1px solid var(--border);border-radius:22px;padding:36px 28px;box-shadow:var(--sh1);}
  .denied-ic{width:68px;height:68px;margin:0 auto 16px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(139,92,246,.14);color:var(--purple);}
  .denied-card h1{font-size:1.35rem;margin:0 0 10px;color:var(--white);}
  .denied-card p{color:var(--gray1);margin:0 0 8px;line-height:1.55;}
  .denied-card .denied-sub{font-size:13px;color:var(--gray2);}
  .denied-actions{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:20px;}
      `}</style>
    </AdminLayout>
  );
}
