import React, { useEffect, useRef, useState } from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { CourseIcon } from "@/components/CourseIcon";
import { useSpa } from "@/context/SpaContext";
import { openKyro } from "@/components/KyroMount";
import type { SpaPayload } from "@/types/spa";

const TOPICS = [
  "Python Programming",
  "Data Science",
  "Machine Learning",
  "Deep Learning & Neural Networks",
  "NLP",
  "LLMs & Generative AI",
  "EDA & Data Visualization",
  "Quantum Computing",
];

function escHtml(t: string): string {
  return String(t ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderMd(t: string): string {
  if (!t) return "";
  return escHtml(t)
    .replace(/```(\w*)\n?([\s\S]*?)```/g, (_, _l, code) => `<pre><code>${code}</code></pre>`)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
    .replace(/^### (.+)$/gm, '<h4 style="font-family:\'Syne\',sans-serif;margin:7px 0 3px;font-size:.88rem;color:var(--white);">$1</h4>')
    .replace(/^## (.+)$/gm, '<h3 style="font-family:\'Syne\',sans-serif;margin:9px 0 4px;color:var(--white);">$1</h3>')
    .replace(/^[-•] (.+)$/gm, '<li style="margin:3px 0 3px 16px;color:var(--gray1);">$1</li>')
    .replace(/^\d+\. (.+)$/gm, '<li style="margin:3px 0 3px 16px;list-style:decimal;color:var(--gray1);">$1</li>')
    .replace(/\n\n/g, "<br><br>")
    .replace(/\n/g, "<br>");
}

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  source?: string;
  created_at?: string;
}

export function AiTutorPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { toast } = useSpa();
  const topicsCovered: any[] = c.topics_covered || [];
  const coveredSet = new Set(topicsCovered.map((t) => t.topic));
  const [topic, setTopic] = useState<string>(c.active_subject || "Python Programming");
  useEffect(() => {
    if (c.active_subject) setTopic(String(c.active_subject));
  }, [c.active_subject]);
  const [messages, setMessages] = useState<ChatMsg[]>(() =>
    (c.history || []).map((m: any) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: String(m.content || ""),
      source: m.source,
      created_at: m.created_at,
    }))
  );
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [micOn, setMicOn] = useState(false);
  const [warnMsg, setWarnMsg] = useState<string | null>(null);
  const msgAreaRef = useRef<HTMLDivElement>(null);
  const recogRef = useRef<any>(null);

  useEffect(() => {
    if (msgAreaRef.current) msgAreaRef.current.scrollTop = msgAreaRef.current.scrollHeight;
  }, [messages, busy]);

  const speak = (txt: string) => {
    if (!window.speechSynthesis || !voiceOn) return;
    window.speechSynthesis.cancel();
    const clean = txt.replace(/```[\s\S]*?```/g, "Here is a code example.").replace(/`[^`]+`/g, "").replace(/[#*_<>]/g, "").slice(0, 600);
    const u = new SpeechSynthesisUtterance(clean);
    u.rate = 0.9;
    u.pitch = 1.05;
    const vs = window.speechSynthesis.getVoices();
    const v = vs.find((x) => x.name.includes("Google") && x.lang.startsWith("en")) || vs.find((x) => x.lang.startsWith("en"));
    if (v) u.voice = v;
    window.speechSynthesis.speak(u);
  };

  const sendMessage = async (textOverride?: string) => {
    if (busy) return;
    const msg = (textOverride ?? input).trim();
    if (!msg) return;
    setBusy(true);
    setInput("");
    const nextHist = [...messages, { role: "user" as const, content: msg }];
    setMessages(nextHist);
    try {
      const fd = new FormData();
      fd.append("message", msg);
      fd.append("subject", topic);
      fd.append("history_json", JSON.stringify(nextHist.slice(-10).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))));
      const res = await fetch("/aitutor/chat", { method: "POST", body: fd, credentials: "same-origin" });
      const data = await res.json();
      if (data.error) {
        setWarnMsg(data.error);
        setMessages((prev) => [...prev, { role: "assistant", content: String(data.error) }]);
      } else if (data.reply) {
        setWarnMsg(null);
        setMessages((prev) => [...prev, { role: "assistant", content: String(data.reply), source: data.source }]);
        if (voiceOn) window.setTimeout(() => speak(String(data.reply)), 300);
        if (data.xp_earned) toast("+5 XP");
      }
    } catch {
      setWarnMsg("Could not reach the AI tutor. Check your connection and try again.");
      setMessages((prev) => [...prev, { role: "assistant", content: "Could not reach the AI tutor. Please try again in a moment." }]);
    } finally {
      setBusy(false);
    }
  };

  const healthCheck = async () => {
    setWarnMsg("Checking...");
    try {
      const r = await fetch("/aitutor/health", { credentials: "same-origin" });
      const d = await r.json();
      if (d.ok) setWarnMsg(null);
      else setWarnMsg(d.provider === "ollama" ? "The chat AI is not running. On a PC: open a terminal and run ollama serve." : "The chat AI is not available right now.");
    } catch {
      setWarnMsg("Server error. Try refreshing.");
    }
  };

  const toggleMic = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      window.alert("Voice input works in Chrome only!");
      return;
    }
    if (recogRef.current) {
      recogRef.current.stop();
      recogRef.current = null;
      setMicOn(false);
      return;
    }
    const r = new SR();
    r.lang = "en-IN";
    r.continuous = false;
    r.interimResults = false;
    recogRef.current = r;
    setMicOn(true);
    r.onresult = (e: any) => {
      const transcript = e.results?.[0]?.[0]?.transcript || "";
      setMicOn(false);
      recogRef.current = null;
      if (transcript) void sendMessage(transcript);
    };
    r.onerror = () => { setMicOn(false); recogRef.current = null; };
    r.onend = () => { setMicOn(false); recogRef.current = null; };
    r.start();
  };

  return (
    <StudentLayout title="Prof. TarvyX — AI Tutor" page="aitutor" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div className="tutor-shell">
        <div className="tutor-side">
          <h3><Icon name="book" size={14} /> Topics</h3>
          {TOPICS.map((sub) => (
            <button
              key={sub}
              type="button"
              className={`topic-btn course-topic-btn${topic === sub ? " on" : ""}`}
              onClick={() => {
                setTopic(sub);
                void sendMessage(`I want to learn ${sub}. Give me a structured overview: what it is, why it matters, key concepts, and a simple Python example if applicable.`);
              }}
            >
              <span className="icon-chip"><CourseIcon course={sub} size={28} /></span>
              <span>{sub}</span>
              {coveredSet.has(sub) && <span style={{ marginLeft: "auto", color: "var(--green)", fontSize: ".7rem" }}><Icon name="check-circle" size={14} /></span>}
            </button>
          ))}

          <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
            <h3><Icon name="zap" size={14} /> Quick Actions</h3>
            <button type="button" className="topic-btn" onClick={() => void sendMessage(`Quiz me on ${topic}`)}><span className="icon-chip"><Icon name="target" size={16} /></span>Quiz Me</button>
            <button type="button" className="topic-btn" onClick={() => void sendMessage(`Give me a coding challenge on ${topic}`)}><span className="icon-chip"><Icon name="laptop" size={16} /></span>Code Challenge</button>
            <button type="button" className="topic-btn" onClick={() => void sendMessage(`What should I learn next after ${topic}`)}><span className="icon-chip"><Icon name="map" size={16} /></span>What&apos;s Next?</button>
            <button type="button" className="topic-btn" onClick={() => void sendMessage(`Explain ${topic} with real-world example and code`)}><span className="icon-chip"><Icon name="globe" size={16} /></span>Real Example</button>
          </div>

          {topicsCovered.length > 0 && (
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
              <h3><Icon name="check-circle" size={14} /> Covered</h3>
              {topicsCovered.map((t, i) => (
                <div key={i} style={{ fontSize: ".74rem", fontWeight: 600, color: "var(--green)", padding: "3px 0" }}>
                  <Icon name="check-circle" size={13} /> {t.topic}
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: 12 }}>
            <form method="post" action="/aitutor/clear">
              <button className="topic-btn" type="submit" style={{ color: "var(--coral)", borderColor: "rgba(232,97,74,.3)" }}>
                <Icon name="trash" size={16} /> Clear History
              </button>
            </form>
          </div>
        </div>

        <div className="tutor-main">
          <div className="tutor-head">
            <div className="prof-av"><Icon name="ai-tutor" size={20} /></div>
            <div>
              <div className="prof-nm">Prof. TarvyX — AI Virtual Teacher</div>
              <div className="prof-st">
                <span className="online-dot" />24/7 Online · {c.chat_provider === "groq" ? "Groq" : "Ollama"} powered · <Icon name="volume" size={13} /> Voice enabled
              </div>
            </div>
            <div id="topicBadge" style={{ background: "var(--purple-lt)", color: "var(--purple)", borderRadius: 20, padding: "5px 13px", fontSize: ".76rem", fontWeight: 700, border: "1px solid rgba(139,92,246,.2)", marginLeft: "auto" }}>
              {topic}
            </div>
            <button type="button" className="btn btn-sm btn-purple" onClick={() => openKyro("Chat")}>
              <Icon name="sparkles" size={14} /> Ask Kyro
            </button>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: ".76rem", fontWeight: 600, cursor: "pointer", color: "var(--gray2)" }}>
              <input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} /> <Icon name="volume" size={14} /> Voice
            </label>
          </div>

          {warnMsg && (
            <div className="warn-bar">
              <Icon name="alert" size={16} /> <span>{warnMsg}</span>
              <button type="button" onClick={() => void healthCheck()} style={{ marginLeft: "auto", background: "var(--coral)", color: "#fff", border: "none", borderRadius: 7, padding: "4px 11px", fontSize: ".72rem", fontWeight: 700, cursor: "pointer" }}>
                Retry
              </button>
            </div>
          )}

          <div className="tutor-msgs" id="msgArea" ref={msgAreaRef}>
            {messages.length === 0 && (
              <div className="tmsg ai" style={{ maxWidth: "82%" }}>
                <div>
                  <strong>Namaste! I&apos;m Prof. TarvyX</strong> — your AI Virtual Teacher, here 24/7!
                  <br /><br />
                  I&apos;ll teach, quiz you, give code examples and guide your path. I speak my answers aloud <Icon name="volume" size={14} />
                  <br /><br />
                  <strong>Topics:</strong> Python · Data Science · ML · Deep Learning · NLP · LLMs · EDA · Quantum
                  <br /><br />
                  <strong>Pick a topic on the left or just ask me anything!</strong>
                </div>
                <div className="mmeta">
                  <Icon name="graduation" size={13} /> Prof. TarvyX{" "}
                  <button type="button" className="speak-btn" onClick={() => speak("Namaste! I am Prof. TarvyX, your AI Virtual Teacher, here 24/7!")}>
                    <Icon name="volume" size={12} /> Listen
                  </button>
                </div>
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className={`tmsg ${m.role === "user" ? "user" : "ai"}`}>
                <div className="mbody" dangerouslySetInnerHTML={{ __html: m.role === "user" ? escHtml(m.content) : renderMd(m.content) }} />
                <div className="mmeta">
                  {m.role === "user" ? "You" : `Prof. TarvyX${m.source === "ollama" ? " · via Ollama" : ""}`}
                  {m.role === "assistant" && (
                    <button type="button" className="speak-btn" onClick={() => speak(m.content)}>
                      <Icon name="volume" size={12} /> Listen
                    </button>
                  )}
                  {m.created_at ? ` · ${m.created_at.slice(0, 16)}` : ""}
                </div>
              </div>
            ))}

            {busy && (
              <div className="tmsg ai">
                <div className="typing-dots">
                  <div className="dot" /><div className="dot" /><div className="dot" />
                  <span style={{ fontSize: ".72rem", color: "var(--gray3)", marginLeft: 6 }}>Prof. TarvyX is thinking...</span>
                </div>
              </div>
            )}
          </div>

          <div className="tutor-inp-area">
            <div className="inp-row">
              <button type="button" className={`mic-btn${micOn ? " on" : ""}`} onClick={toggleMic} title="Voice input"><Icon name="mic" size={18} /></button>
              <textarea
                className="tutor-inp"
                placeholder="Ask Prof. TarvyX anything about Python, ML, Data Science, LLMs..."
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
              />
              <button type="button" className="send-btn" disabled={busy} onClick={() => void sendMessage()}>
                Send <Icon name="send" size={14} />
              </button>
            </div>
            <div className="qp-row">
              <button type="button" className="qp" onClick={() => void sendMessage(`Explain ${topic} simply`)}><Icon name="question" size={13} />Explain</button>
              <button type="button" className="qp" onClick={() => void sendMessage(`Python code example for ${topic}`)}><Icon name="laptop" size={13} />Code</button>
              <button type="button" className="qp" onClick={() => void sendMessage(`Quiz me on ${topic}`)}><Icon name="target" size={13} />Quiz</button>
              <button type="button" className="qp" onClick={() => void sendMessage(`Real world uses of ${topic}`)}><Icon name="globe" size={13} />Use cases</button>
              <button type="button" className="qp" onClick={() => void sendMessage(`Common mistakes in ${topic}`)}><Icon name="alert" size={13} />Mistakes</button>
              <button type="button" className="qp" onClick={() => void sendMessage(`Best way to practice ${topic}`)}><Icon name="dumbbell" size={13} />Practice</button>
            </div>
          </div>
        </div>
      </div>

      <style>{`
.page{padding:0!important;}
.tutor-shell{display:grid;grid-template-columns:240px 1fr;height:calc(100vh - 58px);}
.tutor-side{background:var(--bg2);border-right:1px solid var(--border);padding:16px 12px;overflow-y:auto;}
.tutor-side h3{font-family:var(--font-body);font-size:.68rem;font-weight:600;color:var(--gray3);text-transform:uppercase;letter-spacing:.09em;margin:6px 4px 8px;display:flex;align-items:center;gap:6px;}
.topic-btn{display:flex;align-items:center;width:100%;text-align:left;padding:8px 10px;border-radius:10px;border:1px solid transparent;background:transparent;font-size:.84rem;font-weight:600;cursor:pointer;margin-bottom:2px;transition:background-color .15s,border-color .15s,color .15s;color:var(--gray1);font-family:inherit;box-shadow:none;}
.topic-btn:hover{background:var(--bg3);color:var(--white);}
.topic-btn.on{background:var(--purple-lt);color:var(--purple);}
.topic-btn .icon-chip{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;margin-right:10px;flex-shrink:0;}
.qp-row{display:flex;gap:6px;flex-wrap:wrap;margin-top:9px;}
.qp{background:var(--card);color:var(--gray1);border:1px solid var(--border2);border-radius:999px;padding:5px 11px;font-size:.76rem;font-weight:600;cursor:pointer;transition:background-color .15s,border-color .15s;white-space:nowrap;display:inline-flex;align-items:center;gap:6px;}
.qp:hover{border-color:var(--brand-400);color:var(--purple);background:var(--purple-gl);}
.tutor-main{display:flex;flex-direction:column;background:var(--bg);min-height:0;}
.tutor-head{background:var(--bg2);padding:13px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:12px;flex-wrap:wrap;}
.prof-av{width:42px;height:42px;border-radius:12px;background:var(--purple-lt);color:var(--purple);display:flex;align-items:center;justify-content:center;flex-shrink:0;}
.prof-nm{font-family:var(--font-head);font-size:.95rem;font-weight:700;color:var(--white);}
.prof-st{font-size:.7rem;color:var(--gray3);}
.online-dot{width:7px;height:7px;border-radius:50%;background:var(--green);display:inline-block;margin-right:4px;animation:blink 1.5s ease-in-out infinite;}
@keyframes blink{0%,100%{opacity:1}50%{opacity:.3}}
.tutor-msgs{flex:1;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:10px;}
.tmsg{max-width:76%;padding:12px 15px;border-radius:14px;font-size:.86rem;line-height:1.65;}
.tmsg.user{background:var(--purple);color:#fff;border-radius:14px 14px 4px 14px;align-self:flex-end;}
.tmsg.ai{background:var(--card);color:var(--gray1);border:1px solid var(--border);border-radius:14px 14px 14px 4px;align-self:flex-start;}
.tmsg.ai pre{background:#0E1726;color:#D7F5EE;border-radius:8px;padding:11px;font-size:.75rem;overflow-x:auto;margin:7px 0;font-family:'Courier New',monospace;white-space:pre-wrap;border:1px solid var(--border);}
.tmsg.ai code{background:var(--purple-lt);color:var(--purple);border-radius:4px;padding:2px 5px;font-size:.77rem;}
.mmeta{font-size:.63rem;opacity:.5;margin-top:5px;display:flex;align-items:center;gap:7px;}
.speak-btn{background:var(--purple-lt);border:none;cursor:pointer;font-size:.7rem;padding:2px 7px;border-radius:5px;color:var(--purple);font-weight:600;display:inline-flex;align-items:center;gap:3px;}
.speak-btn:hover{background:var(--purple);color:#fff;}
.tutor-inp-area{background:var(--bg2);border-top:1px solid var(--border);padding:13px 20px;}
.inp-row{display:flex;gap:8px;align-items:flex-end;}
.tutor-inp{flex:1;border:1px solid var(--border2);border-radius:12px;padding:10px 14px;font-size:.88rem;font-family:inherit;outline:none;resize:none;max-height:120px;background:var(--bg3);color:var(--white);}
.tutor-inp:focus{border-color:var(--purple);}
.send-btn{background:var(--purple);color:#fff;border:none;border-radius:12px;padding:10px 16px;font-family:var(--font-head);font-weight:700;font-size:.88rem;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:6px;}
.send-btn:disabled{opacity:.4;cursor:not-allowed;}
.mic-btn{width:40px;height:40px;border-radius:12px;border:1px solid var(--border2);background:var(--bg3);color:var(--gray2);cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;}
.mic-btn.on{background:var(--coral);border-color:var(--coral);color:#fff;}
.typing-dots{display:flex;gap:4px;align-items:center;}
.dot{width:6px;height:6px;border-radius:50%;background:var(--purple);animation:tdot .8s ease-in-out infinite;}
.dot:nth-child(2){animation-delay:.15s}.dot:nth-child(3){animation-delay:.3s}
@keyframes tdot{0%,100%{transform:translateY(0);opacity:.4}50%{transform:translateY(-4px);opacity:1}}
.warn-bar{background:rgba(232,97,74,.1);border:1px solid rgba(232,97,74,.3);border-radius:var(--r);padding:10px 14px;font-size:.8rem;margin:8px 20px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;color:var(--coral);}
@media(max-width:900px){.tutor-shell{grid-template-columns:1fr;}.tutor-side{display:none;}}
      `}</style>
    </StudentLayout>
  );
}
