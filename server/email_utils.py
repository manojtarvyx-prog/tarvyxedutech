"""Outbound email for TarvyX: branded HTML emails with a plain-text copy.

Every message the app sends goes through here:
  * welcome email with user ID + temporary password  (admin creates an account)
  * password reset by an admin, with the new temporary password
  * "your password was changed" security notice      (any self-service change)
  * one-time verification codes                       (sign-in, reset, confirmations)
  * other security notices                            (e.g. login email changed)

SMTP settings come from environment variables (or a local .env file, never committed):
    SMTP_HOST, SMTP_PORT (587 = STARTTLS, 465 = SSL), SMTP_USER, SMTP_PASS,
    SMTP_FROM_EMAIL (address people see, defaults to SMTP_USER), SMTP_FROM_NAME,
    SITE_URL (public address used in links, e.g. https://tarvy-x-edu-hrwy.vercel.app)
Without SMTP_USER/SMTP_PASS, emails are printed to the console instead ("simulated") and
the caller is told they were not sent; the underlying action still completes.
"""
import html
import os
import smtplib
import ssl
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import formatdate, make_msgid


def _load_env_file(path=".env"):
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env_file()

SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587") or "587")
SMTP_USER = os.environ.get("SMTP_USER", "").strip()
SMTP_PASS = os.environ.get("SMTP_PASS", "").strip()
SMTP_FROM_NAME = os.environ.get("SMTP_FROM_NAME", "TarvyX Edutech").strip() or "TarvyX Edutech"
SMTP_FROM_EMAIL = os.environ.get("SMTP_FROM_EMAIL", "").strip() or SMTP_USER
SUPPORT_EMAIL = os.environ.get("SUPPORT_EMAIL", "").strip() or SMTP_FROM_EMAIL
# SMTP_TLS=off only for a local test mail catcher (Mailpit, MailHog); never for a real server.
SMTP_TLS = os.environ.get("SMTP_TLS", "on").strip().lower() not in ("off", "0", "false", "no")

# Brand (matches the logo and the app's tokens.css)
NAVY, BLUE, FLAME, VIOLET, INK, MUTED, LINE, SOFT = ("#0D1F57", "#2E57D6", "#F45A1C", "#7C3AED",
                                                     "#0F172A", "#64748B", "#E2E8F0", "#F5F3FF")


def email_configured() -> bool:
    return bool(SMTP_USER and SMTP_PASS)


def site_url() -> str:
    """Public address for links in emails. SITE_URL wins; on Vercel the production
    domain is known automatically; server.py sets it for local runs."""
    url = (os.environ.get("SITE_URL") or "").strip().rstrip("/")
    if not url and os.environ.get("VERCEL_PROJECT_PRODUCTION_URL"):
        url = "https://" + os.environ["VERCEL_PROJECT_PRODUCTION_URL"].strip().rstrip("/")
    return url


def absolute(url_or_path: str) -> str:
    """'/login' -> 'https://site/login' when SITE_URL is known; full URLs pass through."""
    if not url_or_path or url_or_path.startswith(("http://", "https://")):
        return url_or_path
    import portals  # each portal has its own address when PORTAL_BASE_DOMAIN is set
    if portals.enabled():
        return portals.portal_url(url_or_path)
    base = site_url()
    return f"{base}{url_or_path}" if base else url_or_path


# ── sending ────────────────────────────────────────────────────────────────
def send_email(to_email: str, subject: str, body_text: str, body_html: str | None = None) -> tuple[bool, str | None]:
    """Returns (ok, error). Never raises: a failed email must not block the action."""
    if not to_email:
        return False, "No email address on file for this account."
    if not email_configured():
        print(f"\n[email:SIMULATED - SMTP not configured] to={to_email}\nSubject: {subject}\n{body_text}\n")
        return False, "Email isn't set up on this server yet, so nothing was sent. Copy or print the details instead."

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"{SMTP_FROM_NAME} <{SMTP_FROM_EMAIL}>"
    msg["To"] = to_email
    msg["Date"] = formatdate(localtime=False)
    msg["Message-ID"] = make_msgid(domain=(SMTP_FROM_EMAIL.split("@")[-1] or "tarvyx.local"))
    if SUPPORT_EMAIL and SUPPORT_EMAIL != SMTP_FROM_EMAIL:
        msg["Reply-To"] = SUPPORT_EMAIL
    msg.set_content(body_text)
    if body_html:
        msg.add_alternative(body_html, subtype="html")
    try:
        context = ssl.create_default_context()
        if SMTP_PORT == 465:
            with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=20, context=context) as server:
                server.login(SMTP_USER, SMTP_PASS)
                server.send_message(msg)
        else:
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as server:
                if SMTP_TLS:
                    server.starttls(context=context)
                    server.login(SMTP_USER, SMTP_PASS)
                server.send_message(msg)
        return True, None
    except Exception as e:
        print(f"[email:ERROR] to={to_email} subject={subject!r}: {e}")
        return False, f"The email could not be sent ({type(e).__name__}). Copy or print the details instead."


_EMAIL_POOL = ThreadPoolExecutor(max_workers=4, thread_name_prefix="tarvyx-mail")


def send_email_async(to_email: str, subject: str, body_text: str, body_html: str | None = None) -> tuple[bool, str | None]:
    """Queue an email on the bounded background pool so HTTP requests (especially
    concurrent logins) never block waiting for SMTP."""
    if not to_email:
        return False, "No email address on file for this account."
    if not email_configured():
        return send_email(to_email, subject, body_text, body_html)
    _EMAIL_POOL.submit(send_email, to_email, subject, body_text, body_html)
    return True, None


def send_otp_email_async(portal_label: str, full_name: str, to_email: str, code: str,
                         purpose: str = "login", valid_minutes: int = 10) -> tuple[bool, str | None]:
    """Background version of send_otp_email: returns immediately when SMTP is configured."""
    if not email_configured():
        return send_otp_email(portal_label, full_name, to_email, code, purpose, valid_minutes)
    _EMAIL_POOL.submit(send_otp_email, portal_label, full_name, to_email, code, purpose, valid_minutes)
    return True, None


def send_notice_async(to_email: str, subject: str, title: str, lines: list[str], tone: str = "info") -> tuple[bool, str | None]:
    """Background version of send_notice."""
    if not email_configured():
        return send_notice(to_email, subject, title, lines, tone)
    _EMAIL_POOL.submit(send_notice, to_email, subject, title, lines, tone)
    return True, None


# ── layout ─────────────────────────────────────────────────────────────────
def _e(s) -> str:
    return html.escape(str(s or ""))


def _layout(preheader: str, title: str, body: str, accent: str = VIOLET) -> str:
    year = datetime.now(timezone.utc).year
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>{_e(title)}</title></head>
<body style="margin:0;padding:0;background:#EEF1F8;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{_e(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF1F8;">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
  <tr><td style="padding:0 4px 14px;font-family:Segoe UI,Helvetica,Arial,sans-serif;">
    <span style="font-size:19px;font-weight:800;letter-spacing:.06em;color:{NAVY};">TARVYX</span>
    <span style="font-size:19px;font-weight:800;letter-spacing:.06em;color:{FLAME};">EDUTECH</span>
  </td></tr>
  <tr><td style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(15,23,42,.08);">
    <div style="height:5px;background:{accent};background-image:linear-gradient(90deg,{NAVY},{BLUE} 45%,{FLAME});"></div>
    <div style="padding:30px 30px 26px;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:{INK};font-size:15px;line-height:1.6;">
      <h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;color:{NAVY};">{_e(title)}</h1>
      {body}
    </div>
  </td></tr>
  <tr><td style="padding:18px 8px 0;font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:{MUTED};text-align:center;">
    This is an automatic message from TarvyX Edutech. Never share your password or verification codes &mdash;
    TarvyX staff will never ask for them.<br>&copy; {year} TarvyX Edutech
  </td></tr>
</table></td></tr></table></body></html>"""


def _p(text: str) -> str:
    return f'<p style="margin:0 0 14px;">{text}</p>'


def _details(rows) -> str:
    cells = "".join(
        f'<tr><td style="padding:9px 14px;color:{MUTED};font-size:13px;white-space:nowrap;border-top:1px solid {LINE};">{_e(k)}</td>'
        f'<td style="padding:9px 14px;font-size:14px;font-weight:600;border-top:1px solid {LINE};'
        f'{"font-family:Consolas,Menlo,monospace;font-size:15px;letter-spacing:.02em;" if mono else ""}">{_e(v)}</td></tr>'
        for k, v, mono in rows)
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px;'
            f'background:{SOFT};border:1px solid #DDD6FE;border-radius:12px;border-collapse:separate;overflow:hidden;">'
            f'{cells}</table>')


def _button(label: str, url: str) -> str:
    if not url.startswith(("http://", "https://")):
        return _p(f'Sign in at: <b>{_e(url)}</b>')
    return (f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 22px;"><tr>'
            f'<td style="border-radius:10px;background:{VIOLET};background-image:linear-gradient(135deg,{VIOLET},#A855F7);">'
            f'<a href="{_e(url)}" style="display:inline-block;padding:12px 26px;font-family:Segoe UI,Helvetica,Arial,sans-serif;'
            f'font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">{_e(label)}</a></td></tr></table>'
            f'<p style="margin:-10px 0 18px;font-size:12px;color:{MUTED};">Or open: <a href="{_e(url)}" style="color:{BLUE};">{_e(url)}</a></p>')


def _callout(text: str, tone: str = "info") -> str:
    bg, bd, fg = {"info": ("#EFF6FF", "#BFDBFE", "#1E3A8A"), "warn": ("#FFF7ED", "#FED7AA", "#9A3412")}[tone]
    return (f'<div style="margin:0 0 6px;padding:12px 14px;border-radius:10px;background:{bg};border:1px solid {bd};'
            f'color:{fg};font-size:13px;line-height:1.55;">{text}</div>')


def _now_label() -> str:
    """Time shown in emails, in the school's time zone (APP_TIMEZONE_OFFSET, default India +05:30)."""
    raw = (os.environ.get("APP_TIMEZONE_OFFSET") or "+05:30").strip()
    label = (os.environ.get("APP_TIMEZONE_LABEL") or ("IST" if raw == "+05:30" else "UTC" + raw)).strip()
    try:
        sign = -1 if raw.startswith("-") else 1
        hh, mm = (raw.lstrip("+-").split(":") + ["0"])[:2]
        tz = timezone(sign * timedelta(hours=int(hh), minutes=int(mm)))
    except ValueError:
        tz, label = timezone.utc, "UTC"
    return datetime.now(tz).strftime("%d %b %Y, %I:%M %p ") + label


# ── messages ───────────────────────────────────────────────────────────────
def send_welcome_email(portal_label: str, login_url: str, full_name: str, to_email: str,
                       member_id: str, temp_password: str) -> tuple[bool, str | None]:
    """New account created by an admin: user ID, temporary password, sign-in link."""
    login_url = absolute(login_url)
    first = (full_name or "there").split()[0]
    subject = f"Welcome to TarvyX Edutech - your {portal_label} account is ready"
    text = (f"Hi {first},\n\nWelcome to TarvyX Edutech! Your {portal_label} account is ready.\n\n"
            f"  User ID:            {member_id}\n  Email:              {to_email}\n  Temporary password: {temp_password}\n\n"
            f"Sign in: {login_url}\n\nSign in with your user ID or email. You'll choose your own password the first time.\n"
            f"Never share your password with anyone.\n\n- TarvyX Edutech")
    body = (_p(f"Hi {_e(first)},")
            + _p(f"Welcome to <b>TarvyX Edutech</b>! Your <b>{_e(portal_label)}</b> account has been created. "
                 "Here are your sign-in details:")
            + _details([("User ID", member_id, True), ("Email", to_email, False), ("Temporary password", temp_password, True)])
            + _button(f"Sign in to {portal_label}", login_url)
            + _callout("<b>First sign-in:</b> you can use your user ID or email. For your security you'll be asked to "
                       "choose your own password straight away, and this temporary one will stop working."))
    return send_email(to_email, subject, text, _layout(f"Your user ID is {member_id}", "Your account is ready", body))


def send_password_change_email(portal_label: str, login_url_hint: str, full_name: str,
                               to_email: str, new_password: str, member_id: str = "") -> tuple[bool, str | None]:
    """An admin reset this person's password: new temporary password."""
    login_url = absolute(login_url_hint)
    first = (full_name or "there").split()[0]
    subject = f"Your TarvyX {portal_label} password has been reset"
    text = (f"Hi {first},\n\nAn administrator reset the password for your TarvyX {portal_label} account "
            f"on {_now_label()}.\n\n" + (f"  User ID:            {member_id}\n" if member_id else "")
            + f"  Email:              {to_email}\n  Temporary password: {new_password}\n\nSign in: {login_url}\n"
            "You'll be asked to choose your own password straight away.\n\n"
            "If you didn't ask for this, contact your school admin right away.\n\n- TarvyX Edutech")
    rows = ([("User ID", member_id, True)] if member_id else []) + [("Email", to_email, False),
                                                                     ("Temporary password", new_password, True)]
    body = (_p(f"Hi {_e(first)},")
            + _p(f"An administrator reset the password for your <b>{_e(portal_label)}</b> account on {_e(_now_label())}. "
                 "Use this temporary password to sign in:")
            + _details(rows)
            + _button("Sign in and choose a new password", login_url)
            + _callout("You'll be asked to choose your own password as soon as you sign in. "
                       "<b>Didn't ask for this?</b> Contact your school admin right away.", "warn"))
    return send_email(to_email, subject, text, _layout("Your password was reset by an administrator",
                                                       "Your password has been reset", body, FLAME))


def send_password_changed_notice(portal_label: str, full_name: str, to_email: str, how: str,
                                 login_url: str = "") -> tuple[bool, str | None]:
    """Security notice after the person changed their own password (no password included)."""
    first = (full_name or "there").split()[0]
    login_url = absolute(login_url) if login_url else ""
    subject = f"Your TarvyX {portal_label} password was changed"
    text = (f"Hi {first},\n\nThe password for your TarvyX {portal_label} account ({to_email}) was changed "
            f"on {_now_label()} ({how}).\n\nIf this was you, there's nothing to do.\n"
            "If it wasn't you, reset your password now using 'Forgot password' on the sign-in page and contact "
            "your school admin.\n\n- TarvyX Edutech")
    body = (_p(f"Hi {_e(first)},")
            + _p(f"The password for your <b>{_e(portal_label)}</b> account was changed.")
            + _details([("Account", to_email, False), ("When", _now_label(), False), ("How", how, False)])
            + _p("If this was you, there's nothing else to do.")
            + _callout("<b>Wasn't you?</b> Use <b>Forgot password</b> on the sign-in page to secure your account, "
                       "then tell your school admin straight away. Other devices have been signed out.", "warn")
            + (_p(f'<a href="{_e(login_url)}" style="color:{BLUE};">Go to the sign-in page</a>')
               if login_url.startswith("http") else ""))
    return send_email(to_email, subject, text, _layout("Security notice: your password was changed",
                                                       "Your password was changed", body))


def send_otp_email(portal_label: str, full_name: str, to_email: str, code: str,
                   purpose: str, valid_minutes: int) -> tuple[bool, str | None]:
    """One-time verification code for signing in, resetting or confirming a change."""
    action = {"reset": "reset your password", "pwchange": "confirm your new password",
              "emailchange": "confirm this as your new sign-in email"}.get(purpose, "finish signing in")
    first = (full_name or "there").split()[0]
    subject = f"{code} is your TarvyX verification code"
    text = (f"Hi {first},\n\nUse this code to {action} on your TarvyX {portal_label} account:\n\n    {code}\n\n"
            f"It expires in {valid_minutes} minutes and works once.\n"
            "If you didn't request it, ignore this email - your account is unchanged.\n\n- TarvyX Edutech")
    spaced = " ".join(code)
    body = (_p(f"Hi {_e(first)},")
            + _p(f"Use this code to <b>{_e(action)}</b> on your {_e(portal_label)} account:")
            + f'<div style="margin:4px 0 18px;padding:18px;text-align:center;background:{SOFT};border:1px dashed #C4B5FD;'
              f'border-radius:12px;font-family:Consolas,Menlo,monospace;font-size:30px;font-weight:800;letter-spacing:.28em;'
              f'color:{NAVY};">{_e(spaced)}</div>'
            + _p(f'<span style="color:{MUTED};font-size:13px;">The code expires in {valid_minutes} minutes and can be used once.</span>')
            + _callout("Didn't request this? You can ignore this email &mdash; nobody can sign in without the code."))
    return send_email(to_email, subject, text, _layout(f"Your code: {code}", "Your verification code", body))


def send_notice(to_email: str, subject: str, title: str, lines: list[str], tone: str = "info") -> tuple[bool, str | None]:
    """Generic branded security notice (e.g. sign-in email changed)."""
    text = "\n\n".join(lines) + "\n\n- TarvyX Edutech"
    body = "".join(_p(_e(l)) for l in lines[:-1]) + (_callout(_e(lines[-1]), tone) if lines else "")
    return send_email(to_email, subject, text, _layout(title, title, body))
