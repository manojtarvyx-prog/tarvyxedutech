import React from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { BrandIcon } from "@/components/BrandIcon";
import type { SpaPayload } from "@/types/spa";

const SUBJECT_OPTIONS = ["Python Programming", "Data Science", "Machine Learning", "NLP", "LLMs & GenAI", "EDA", "Quantum Computing", "General"];

export function CommunityPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const student = c.student || {};
  const doubts: any[] = c.doubts || [];
  const upcomingBirthdays: any[] = c.upcoming_birthdays || [];
  const posts: any[] = c.posts || [];

  return (
    <StudentLayout title="Community" page="community" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <section className="card" style={{ marginBottom: 14 }}>
        <h2>Student wishes</h2>
        <small>Send one private wish per student each day. Up to 240 characters.</small>
        {c.wish_status && <p role="status">{c.wish_status === "sent" ? "Wish sent!" : c.wish_status === "duplicate" ? "You already wished this student today." : "Choose another student and enter a message."}</p>}
        <form method="post" action="/community/wish" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBlock: 12 }}>
          <select className="inp" name="recipient_id" aria-label="Recipient" required defaultValue="">
            <option value="">Choose a student</option>
            {(c.recipients || []).map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <input className="inp" name="message" maxLength={240} placeholder="Write a kind wish" required />
          <button type="submit" className="btn btn-purple">Send wish</button>
        </form>
        {(c.wishes || []).map((w: any, i: number) => <p key={i}><b>{w.full_name}</b> · {w.sent_on} — {w.message}</p>)}
      </section>
      {c.wof && (
        <div className="wof-banner bounce-in">
          <BrandIcon name="leaderboard" size={40} className="wof-star" />
          <div>
            <div className="wof-label"><span className="ei"><Icon name="trophy" /></span> Wall of Fame — Teacher&apos;s Pick</div>
            <div className="wof-name">{c.wof.full_name} <Avatar code={c.wof.avatar_emoji} size={20} avatarIds={payload.globals.avatar_ids} /></div>
            <div className="wof-proj">{c.wof.proj_title} · Pinned by {c.wof.pinned_by}</div>
          </div>
        </div>
      )}

      <div className="g2" style={{ alignItems: "start" }}>
        <div>
          <div className="card" style={{ marginBottom: 14 }}>
            <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="community" size={17} /></span>Ask a Doubt</div></div>
            <form method="post" action="/community/doubt">
              <select name="subject" className="inp" style={{ marginBottom: 8 }}>
                {SUBJECT_OPTIONS.map((s) => <option key={s}>{s}</option>)}
              </select>
              <textarea name="question" className="inp" placeholder="Type your question…" required />
              <button className="btn btn-purple" style={{ width: "100%", justifyContent: "center", marginTop: 8 }} type="submit">
                <span className="ic-plain content-button-icon"><Icon name="community" size={15} /></span>Ask
              </button>
            </form>
          </div>
          <div className="card">
            <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="community" size={17} /></span>My private questions</div></div>
            {doubts.length > 0 ? doubts.map((d, i) => (
              <div key={d.id || i} className="doubt-card">
                <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <Avatar code={d.avatar_emoji} size={18} avatarIds={payload.globals.avatar_ids} />
                  <div style={{ flex: 1 }}>
                    <div className="doubt-q">{d.question}</div>
                    <div className="doubt-meta">
                      {d.full_name} · {d.subject} · {String(d.asked_on || "").slice(0, 10)}{" "}
                      <span className={`tag ${d.status === "answered" ? "tag-green" : "tag-yellow"}`} style={{ marginLeft: 5 }}>{d.status === "answered" ? "Answered" : "Open"}</span>
                    </div>
                    {student.id === d.student_id && (
                      <div style={{ marginTop: 8 }}>
                        <details key={d.question + d.subject}>
                          <summary className="btn btn-ghost btn-sm">Edit question</summary>
                          <form method="post" action={`/community/doubt/${d.id}/edit`}
                            onSubmit={(e) => e.currentTarget.closest("details")?.removeAttribute("open")}>
                            <select aria-label="Subject" name="subject" className="inp" defaultValue={d.subject}>
                              {SUBJECT_OPTIONS.map((subject) => <option key={subject}>{subject}</option>)}
                            </select>
                            <textarea aria-label="Question" className="inp" name="question" required defaultValue={d.question}
                              onInput={(e) => e.currentTarget.setCustomValidity(e.currentTarget.value.trim() ? "" : "Enter a question.")} />
                            <button className="btn btn-purple btn-sm" type="submit">Save changes</button>
                          </form>
                        </details>
                        <form method="post" action={`/community/doubt/${d.id}/delete`}
                          data-confirm="Delete this question and any teacher answer?">
                          <button type="submit" className="btn btn-ghost btn-sm">Delete question</button>
                        </form>
                      </div>
                    )}
                    {d.answer && <div className="doubt-ans"><span className="doubt-ans-lbl">Teacher&apos;s Answer</span>{d.answer}</div>}
                  </div>
                </div>
              </div>
            )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No doubts yet. Ask the first one!</p>}
          </div>
        </div>

        <div>
          <div className="card" id="birthdaysSection" style={{ marginBottom: 14, scrollMarginTop: 20 }}>
            <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="birthday" size={17} /></span>Upcoming Birthdays</div></div>
            {upcomingBirthdays.length > 0 ? upcomingBirthdays.map((b, i) => (
              <div key={b.id || i} className="mini-person">
                <div className="mini-av"><Avatar code={b.avatar_emoji} size={24} avatarIds={payload.globals.avatar_ids} /></div>
                <div style={{ flex: 1 }}>
                  <div className="mini-name">{b.full_name}{b.id === student.id && <span style={{ color: "var(--purple)", fontSize: ".68rem" }}> (you)</span>}</div>
                  {b.days_until === 0 && (b.id === student.id ? <b>Happy Birthday, {b.full_name}!</b> :
                    <form method="post" action="/community/wish">
                      <input type="hidden" name="recipient_id" value={b.id} />
                      <button className="btn btn-purple btn-xs" type="submit" name="message" value="Happy Birthday!">Wish Happy Birthday</button>
                    </form>)}
                  <div className="mini-sub">{b.days_until === 0 ? "Today!" : `${b.bday_display} · in ${b.days_until} day${b.days_until !== 1 ? "s" : ""}`}</div>
                </div>
              </div>
            )) : <p style={{ color: "var(--gray3)", fontSize: ".82rem", textAlign: "center", padding: 14 }}>No birthdays on file yet.</p>}
          </div>
          <div className="card" style={{ marginBottom: 14 }}>
            <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="community" size={17} /></span>Discussion Forum</div></div>
            <form method="post" action="/community/post">
              <select name="subject" className="inp" style={{ marginBottom: 8 }}>
                {SUBJECT_OPTIONS.map((s) => <option key={s}>{s}</option>)}
              </select>
              <textarea name="body" className="inp" placeholder="Share a tip or start a discussion…" required />
              <button className="btn btn-purple btn-sm" style={{ width: "100%", justifyContent: "center", marginTop: 8 }} type="submit">
                <span className="ic-plain content-button-icon"><Icon name="community" size={15} /></span>Post
              </button>
            </form>
          </div>
          {posts.length > 0 ? posts.map((p, i) => (
            <div key={p.id || i} className="forum-card">
              <div className="forum-author"><Avatar code={p.avatar_emoji} size={18} avatarIds={payload.globals.avatar_ids} /> {p.full_name} · <span style={{ color: "var(--gray3)", fontWeight: 400 }}>{p.subject}</span></div>
              <div className="forum-body">{p.body}</div>
              {p.student_id === student.id && <div style={{ marginBlock: 10 }}>
                <details key={p.subject + p.body}>
                  <summary className="btn btn-ghost btn-sm">Edit post</summary>
                  <form method="post" action={`/community/post/${p.id}/edit`}>
                    <select name="subject" aria-label="Post subject" className="inp" defaultValue={p.subject}>
                      {SUBJECT_OPTIONS.map(x => <option key={x}>{x}</option>)}
                    </select>
                    <textarea name="body" aria-label="Post text" className="inp" defaultValue={p.body} required
                      onInput={e => e.currentTarget.setCustomValidity(e.currentTarget.value.trim() ? "" : "Enter post text.")} />
                    <button type="submit" className="btn btn-purple btn-sm">Save changes</button>
                  </form>
                </details>
                <form method="post" action={`/community/post/${p.id}/delete`} data-confirm="Delete this post?">
                  <button type="submit" className="btn btn-ghost btn-sm">Delete post</button>
                </form>
              </div>}
              <div className="forum-date">{String(p.posted_on || "").slice(0, 10)}</div>
            </div>
          )) : <div className="card" style={{ textAlign: "center", color: "var(--gray3)", padding: 20 }}>No posts yet. Start a discussion!</div>}
        </div>
      </div>
    </StudentLayout>
  );
}
