import React from "react";
import { Icon } from "@/components/Icon";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const GENDER_OPTIONS = ["Male", "Female", "Other", "Prefer not to say"];
const RELATIONSHIP_OPTIONS = ["Father", "Mother", "Guardian", "Grandparent", "Other"];

function SectionHeading({ icon, label, topBorder = true }: { icon: string; label: string; topBorder?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        fontSize: ".74rem",
        fontWeight: 700,
        color: "var(--purple)",
        textTransform: "uppercase",
        letterSpacing: ".04em",
        margin: topBorder ? "12px 0 8px" : "0 0 8px",
        paddingTop: topBorder ? 10 : 0,
        borderTop: topBorder ? "1px solid var(--border)" : "none",
      }}
    >
      <Icon name={icon} size={13} /> {label}
    </div>
  );
}

function CommonAddressAndEmergency({ defaults = {}, includeNotes = true }: { defaults?: Record<string, any>; includeNotes?: boolean }) {
  return (
    <>
      <SectionHeading icon="map-pin" label="Address" />
      <div className="field">
        <label>Street Address</label>
        <textarea className="inp" name="address" rows={2} defaultValue={defaults.address || ""} placeholder="House no., street, landmark" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <div className="field"><label>City</label><input className="inp" name="city" defaultValue={defaults.city || ""} placeholder="City" /></div>
        <div className="field"><label>State</label><input className="inp" name="state" defaultValue={defaults.state || ""} placeholder="State" /></div>
        <div className="field"><label>Pincode</label><input className="inp" name="pincode" defaultValue={defaults.pincode || ""} placeholder="PIN / ZIP" /></div>
      </div>

      <SectionHeading icon="phone" label="Emergency Contact & Notes" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Emergency Contact Name</label><input className="inp" name="emergency_contact_name" defaultValue={defaults.emergency_contact_name || ""} placeholder="Optional" /></div>
        <div className="field"><label>Emergency Contact Phone</label><input className="inp" type="tel" name="emergency_contact_phone" defaultValue={defaults.emergency_contact_phone || ""} placeholder="+91 98765 43210" /></div>
      </div>
      {includeNotes && (
        <div className="field">
          <label>Bio / Admin Remarks</label>
          <textarea className="inp" name="bio_notes" rows={2} defaultValue={defaults.bio_notes || ""} placeholder="Additional notes, background, or remarks…" />
        </div>
      )}
    </>
  );
}

export function TeacherBioFields({ defaults = {}, includeEmail = true }: { defaults?: Record<string, any>; includeEmail?: boolean }) {
  return (
    <>
      <SectionHeading icon="user" label="Personal Details" topBorder={false} />
      <div className="field"><label>Full Name *</label><input className="inp" name="full_name" defaultValue={defaults.full_name || ""} required autoComplete="off" placeholder="First and last name" /></div>
      {includeEmail && (
        <div className="field"><label>Email *</label><input className="inp" type="email" name="email" defaultValue={defaults.email || ""} required autoComplete="off" placeholder="name@example.com" /></div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Contact Number</label><input className="inp" type="tel" name="phone" defaultValue={defaults.phone || ""} placeholder="+91 98765 43210" /></div>
        <div className="field"><label>Alternate Phone</label><input className="inp" type="tel" name="alternate_phone" defaultValue={defaults.alternate_phone || ""} placeholder="Optional" /></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Date of Birth</label><input className="inp" type="date" name="dob" defaultValue={defaults.dob || ""} /></div>
        <div className="field">
          <label>Gender</label>
          <select className="inp" name="gender" defaultValue={defaults.gender || ""}>
            <option value="">— Select —</option>
            {GENDER_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field">
          <label>Blood Group</label>
          <select className="inp" name="blood_group" defaultValue={defaults.blood_group || ""}>
            <option value="">— Select —</option>
            {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
          </select>
        </div>
        <div className="field"><label>Nationality</label><input className="inp" name="nationality" defaultValue={defaults.nationality || ""} placeholder="e.g. Indian" /></div>
      </div>

      <SectionHeading icon="teacher" label="Professional Details" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Subject</label><input className="inp" name="subject" defaultValue={defaults.subject || "General"} placeholder="e.g. Mathematics" /></div>
        <div className="field"><label>Specialization</label><input className="inp" name="specialization" defaultValue={defaults.specialization || ""} placeholder="e.g. AI / Python" /></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Department</label><input className="inp" name="department" defaultValue={defaults.department || ""} placeholder="e.g. Science" /></div>
        <div className="field"><label>Employee Code</label><input className="inp" name="employee_code" defaultValue={defaults.employee_code || ""} placeholder="Optional" /></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Qualification</label><input className="inp" name="qualification" defaultValue={defaults.qualification || ""} placeholder="e.g. M.Sc, B.Ed" /></div>
        <div className="field"><label>Experience (Years)</label><input className="inp" name="experience_years" defaultValue={defaults.experience_years || ""} placeholder="e.g. 5" /></div>
      </div>

      <CommonAddressAndEmergency defaults={defaults} />
    </>
  );
}

export function ParentBioFields({ defaults = {} }: { defaults?: Record<string, any> }) {
  return (
    <>
      <SectionHeading icon="user" label="Personal Details" topBorder={false} />
      <div className="field"><label>Full Name *</label><input className="inp" name="full_name" defaultValue={defaults.full_name || ""} required autoComplete="off" placeholder="First and last name" /></div>
      <div className="field"><label>Email *</label><input className="inp" type="email" name="email" defaultValue={defaults.email || ""} required autoComplete="off" placeholder="name@example.com" /></div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Contact Number</label><input className="inp" type="tel" name="phone" defaultValue={defaults.phone || ""} placeholder="+91 98765 43210" /></div>
        <div className="field"><label>Alternate Phone</label><input className="inp" type="tel" name="alternate_phone" defaultValue={defaults.alternate_phone || ""} placeholder="Optional" /></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field">
          <label>Relationship</label>
          <select className="inp" name="relationship" defaultValue={defaults.relationship || ""}>
            <option value="">— Select —</option>
            {RELATIONSHIP_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <div className="field"><label>Date of Birth</label><input className="inp" type="date" name="dob" defaultValue={defaults.dob || ""} /></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <div className="field">
          <label>Gender</label>
          <select className="inp" name="gender" defaultValue={defaults.gender || ""}>
            <option value="">— Select —</option>
            {GENDER_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Blood Group</label>
          <select className="inp" name="blood_group" defaultValue={defaults.blood_group || ""}>
            <option value="">— Select —</option>
            {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
          </select>
        </div>
        <div className="field"><label>Nationality</label><input className="inp" name="nationality" defaultValue={defaults.nationality || ""} placeholder="e.g. Indian" /></div>
      </div>

      <SectionHeading icon="briefcase" label="Work & Occupation" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Occupation</label><input className="inp" name="occupation" defaultValue={defaults.occupation || ""} placeholder="e.g. Engineer" /></div>
        <div className="field"><label>Organization</label><input className="inp" name="organization" defaultValue={defaults.organization || ""} placeholder="Optional" /></div>
      </div>

      <CommonAddressAndEmergency defaults={defaults} />
    </>
  );
}

export function AdminBioFields({ defaults = {}, includeEmail = true }: { defaults?: Record<string, any>; includeEmail?: boolean }) {
  return (
    <>
      <SectionHeading icon="user" label="Personal Details" topBorder={false} />
      <div className="field"><label>Full Name *</label><input className="inp" name="full_name" defaultValue={defaults.full_name || ""} required autoComplete="off" placeholder="e.g. Priya Sharma" /></div>
      {includeEmail && (
        <div className="field"><label>Email *</label><input className="inp" type="email" name="email" defaultValue={defaults.email || ""} required autoComplete="off" placeholder="name@tarvyxmindsystems.com" /></div>
      )}
      <div className="field"><label>Designation *</label><input className="inp" name="designation" defaultValue={defaults.designation || ""} required placeholder="e.g. Academic Coordinator" /></div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Phone</label><input className="inp" type="tel" name="phone" defaultValue={defaults.phone || ""} placeholder="+91 98765 43210" /></div>
        <div className="field"><label>Alternate Phone</label><input className="inp" type="tel" name="alternate_phone" defaultValue={defaults.alternate_phone || ""} placeholder="Optional" /></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Date of Birth</label><input className="inp" type="date" name="dob" defaultValue={defaults.dob || ""} /></div>
        <div className="field">
          <label>Gender</label>
          <select className="inp" name="gender" defaultValue={defaults.gender || ""}>
            <option value="">— Select —</option>
            {GENDER_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field">
          <label>Blood Group</label>
          <select className="inp" name="blood_group" defaultValue={defaults.blood_group || ""}>
            <option value="">— Select —</option>
            {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
          </select>
        </div>
        <div className="field"><label>Nationality</label><input className="inp" name="nationality" defaultValue={defaults.nationality || ""} placeholder="e.g. Indian" /></div>
      </div>

      <SectionHeading icon="briefcase" label="Work Details" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <div className="field"><label>Department</label><input className="inp" name="department" defaultValue={defaults.department || ""} placeholder="Operations" /></div>
        <div className="field"><label>Qualification</label><input className="inp" name="qualification" defaultValue={defaults.qualification || ""} placeholder="Optional" /></div>
        <div className="field"><label>Employee Code</label><input className="inp" name="employee_code" defaultValue={defaults.employee_code || ""} placeholder="Optional" /></div>
      </div>

      <CommonAddressAndEmergency defaults={defaults} />
    </>
  );
}

export function formatAddress(rec: Record<string, any>): string {
  return [rec.address, rec.city, rec.state, rec.pincode].filter(Boolean).join(", ");
}

export function BioRow({ label, value }: { label: string; value?: string }) {
  return (
    <>
      <span style={{ color: "var(--gray3)" }}>{label}</span>
      <span style={{ color: "var(--white)", whiteSpace: "pre-wrap" }}>{value || "—"}</span>
    </>
  );
}
