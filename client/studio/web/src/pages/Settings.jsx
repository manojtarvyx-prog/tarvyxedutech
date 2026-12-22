import { useEffect, useState } from "react";
import { Moon, Sun, KeyRound, Mail, Phone } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { api, PORTAL } from "../services/api.js";
import { PageHeader, Card, Avatar } from "../components/ui/index.jsx";
import { formatDate } from "../utils/format.js";

export default function Settings() {
  const { teacher, setTeacher, theme, toggleTheme, notify } = useApp();
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (teacher) setPhone(teacher.phone || "");
  }, [teacher]);

  const valid = phone.trim() === "" || /^[+\d][\d\s\-()]{6,19}$/.test(phone.trim());
  const changed = (teacher?.phone || "") !== phone.trim();

  const save = async (e) => {
    e.preventDefault();
    if (!valid || !changed) return;
    setSaving(true);
    try {
      setTeacher(await api.updateTeacher({ phone: phone.trim() }));
      notify("Phone number saved");
    } catch (err) {
      notify(err.message || "Could not save", "danger");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page narrow">
      <PageHeader title="Preferences" subtitle="Your contact details and how the Teacher Portal looks" />

      <Card title="Profile">
        <form className="form" onSubmit={save}>
          <div className="profile-head">
            <Avatar name={teacher?.name || "T"} size={56} />
            <div>
              <strong>{teacher?.name}</strong>
              <span className="muted small block">{teacher?.role} · {teacher?.school}</span>
              {teacher?.joinedOn && <span className="muted small block">Joined {formatDate(teacher.joinedOn, { month: "long", year: "numeric" })}</span>}
            </div>
          </div>
          <div className="form-row">
            <label className="field"><span>Full name</span><input value={teacher?.name ?? ""} readOnly /><small className="muted">Set by your school's admin.</small></label>
            <label className="field"><span>Email</span><input value={teacher?.email ?? ""} readOnly /><small className="muted">Change it from “My profile” (needs a code sent to your email).</small></label>
          </div>
          <div className="form-row">
            <label className="field">
              <span><Phone size={13} /> Phone</span>
              <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98xxxxxxxx" aria-invalid={!valid} />
              {!valid && <small className="field-error">Enter a valid phone number.</small>}
            </label>
            <div className="field field-end">
              <button className="btn btn-primary" disabled={!valid || !changed || saving}>{saving ? <><span className="btn-spin" aria-hidden /> Saving…</> : "Save phone"}</button>
            </div>
          </div>
        </form>
      </Card>

      <Card title="Security">
        <div className="setting-row">
          <div>
            <strong><KeyRound size={15} /> Password & email</strong>
            <p className="muted small">Change your password or sign-in email. A one-time code is sent to confirm it's you.</p>
          </div>
          <a className="btn btn-ghost" href={PORTAL.profile}><Mail size={16} /> My profile</a>
        </div>
      </Card>

      <Card title="Appearance">
        <div className="setting-row">
          <div>
            <strong>Theme</strong>
            <p className="muted small">Applies to the whole Teacher Portal and your whiteboards.</p>
          </div>
          <button className="btn btn-ghost" onClick={toggleTheme}>
            {theme === "dark" ? <><Sun size={16} /> Switch to light</> : <><Moon size={16} /> Switch to dark</>}
          </button>
        </div>
      </Card>

    </div>
  );
}
