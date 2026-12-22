import React from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { openKyro } from "@/components/KyroMount";
import type { SpaPayload } from "@/types/spa";

export function AiTutorSoonPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  return (
    <StudentLayout title="AI Tutor" page="aitutor" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <section className="soon card">
        <div className="soon-copy">
          <span className="soon-chip"><Icon name="sparkles" size={14} /> Coming soon</span>
          <h1>Prof. TarvyX, your AI tutor, is almost ready.</h1>
          <p className="soon-lead">We&apos;re giving Prof. TarvyX the final checks so every answer is accurate and safe for learners. You&apos;ll find it right here when it opens.</p>
          <ul className="soon-list">
            <li><Icon name="message-square-text" size={18} /><span><b>Ask anything, any time</b>Step-by-step help with Python, data science, ML and AI.</span></li>
            <li><Icon name="code-xml" size={18} /><span><b>Explains your code</b>Finds the mistake and shows you how to fix it yourself.</span></li>
            <li><Icon name="video" size={18} /><span><b>Live voice lessons</b>Talk to Prof. TarvyX in short live sessions.</span></li>
          </ul>
          <div className="soon-actions">
            <button type="button" className="btn btn-purple" onClick={() => openKyro("Chat")}><Icon name="sparkles" size={16} /> Ask Kyro</button>
            <a className="btn btn-ghost" href="/homework"><Icon name="homework" size={16} /> Go to my homework</a>
            <a className="btn btn-ghost" href="/helpdesk"><Icon name="headset" size={16} /> Ask a teacher instead</a>
          </div>
        </div>
        <figure className="soon-art" aria-hidden="true">
          <span className="soon-ring" />
          <img src="/static/img/prof-tarvy-x-fox.png" alt="" width={320} height={320} decoding="async" />
        </figure>
      </section>
      <style>{`
.soon{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr);gap:24px;align-items:center;padding:40px 44px!important;overflow:hidden}
.soon-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:4px;background:var(--coral-lt);color:var(--coral2);font-size:.78rem;font-weight:700}
.soon h1{font-family:var(--font-serif,var(--font-head));font-size:clamp(1.6rem,2.6vw,2.3rem);line-height:1.15;margin:14px 0 10px;color:var(--white);max-width:20ch}
.soon-lead{color:var(--gray3);max-width:52ch;margin:0 0 22px;font-size:.96rem}
.soon-list{list-style:none;margin:0 0 26px;padding:0;display:grid;gap:14px}
.soon-list li{display:flex;gap:12px;align-items:flex-start;color:var(--coral2)}
.soon-list span{display:flex;flex-direction:column;color:var(--gray3);font-size:.86rem}
.soon-list b{color:var(--white);font-size:.92rem}
.soon-actions{display:flex;gap:10px;flex-wrap:wrap}
.soon-art{position:relative;margin:0;display:flex;justify-content:center;align-items:flex-end;min-height:300px}
.soon-ring{position:absolute;bottom:8%;left:50%;width:78%;aspect-ratio:1;transform:translateX(-50%);border-radius:50%;background:#EEF1F6}
html[data-theme="dark"] .soon-ring{background:#1A2234}
.soon-art img{position:relative;width:min(320px,90%);height:auto;filter:drop-shadow(0 18px 24px rgba(15,26,51,.18))}
@media (max-width:860px){.soon{grid-template-columns:1fr;padding:28px 22px!important}.soon-art{order:-1;min-height:0}.soon-art img{width:190px}}
      `}</style>
    </StudentLayout>
  );
}
