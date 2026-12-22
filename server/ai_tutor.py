"""AI Tutor services for TarvyX: the live class with Aggie and the text chat.

Live class (Student portal → AI Tutor → Live class)
  The 3D teacher runs in the browser (public/aggie, built from aggie/web) and talks to
  the Aggie server (aggie/server), which is hosted separately because it needs a
  permanent WebSocket connection, which Vercel functions cannot keep open.
  TarvyX gives each signed-in student a short-lived signed pass (HMAC with
  AGGIE_SHARED_SECRET); the Aggie server checks it, so only TarvyX students can use it.

    AGGIE_BACKEND_URL    https://your-aggie-server.onrender.com   (where aggie/server runs)
    AGGIE_SHARED_SECRET  the same long random value on both servers

Text chat (Prof. TarvyX)
  Uses Groq when GROQ_API_KEY is set (works on Vercel), otherwise a local Ollama.

    GROQ_API_KEY, GROQ_MODEL (default qwen/qwen3.8-27b), GROQ_FALLBACK_MODELS
    OLLAMA_URL (default http://localhost:11434), OLLAMA_MODEL (default qwen2.5-coder:7b)
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time

import httpx

PASS_TTL_S = 600


def _env(name, default=""):
    return (os.environ.get(name) or default).strip()


# ── live class ──────────────────────────────────────────────────────────────
def live_backend_url() -> str:
    return _env("AGGIE_BACKEND_URL").rstrip("/")


def live_ready() -> bool:
    return bool(live_backend_url() and len(_env("AGGIE_SHARED_SECRET")) >= 16)


def live_problem() -> str:
    """Why the live class can't start, in words an admin can act on ('' = ready)."""
    if not live_backend_url():
        return "AGGIE_BACKEND_URL is not set (the address of the Aggie server)."
    if len(_env("AGGIE_SHARED_SECRET")) < 16:
        return "AGGIE_SHARED_SECRET is missing or shorter than 16 characters."
    return ""


def sign_pass(student_id: int, name: str, grade: str, subject: str) -> str:
    """The signed pass the Aggie server accepts (same format as aggie/server/app/core/auth.py)."""
    payload = {"sid": f"stu-{int(student_id)}", "name": (name or "")[:60], "grade": str(grade or "")[:20],
               "subject": (subject or "")[:60], "exp": int(time.time()) + PASS_TTL_S}
    body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode().rstrip("=")
    sig = hmac.new(_env("AGGIE_SHARED_SECRET").encode(), body.encode(), hashlib.sha256).hexdigest()
    return f"{body}.{sig}"


def live_ticket(student: dict, subject: str = "") -> dict:
    first = (student.get("full_name") or "").split(" ")[0]
    subject = (subject or "").strip()[:60] or "General"
    return {
        "backend_url": live_backend_url(),
        "token": sign_pass(student["id"], first, student.get("grade") or "", subject),
        "session_id": f"stu-{int(student['id'])}-{secrets.token_hex(4)}",
        "name": first,
        "grade": str(student.get("grade") or ""),
        "subject": subject,
        "school": _env("SCHOOL_NAME", "TarvyX Edutech"),
        "expires_in": PASS_TTL_S,
    }


async def live_health(timeout: float = 8) -> dict:
    """Is the Aggie server up? (admin System page, and the AI Tutor page's wake-up call)."""
    if not live_ready():
        return {"ok": False, "detail": live_problem()}
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            r = await client.get(f"{live_backend_url()}/api/v1/health")
        if r.status_code == 200:
            return {"ok": True, "detail": f"Aggie server answering at {live_backend_url()}"}
        return {"ok": False, "detail": f"Aggie server answered HTTP {r.status_code}"}
    except Exception as e:
        return {"ok": False, "detail": f"Aggie server not reachable ({type(e).__name__}). "
                                        "Free hosts sleep when idle; the first visit can take ~1 minute."}


def live_connect_origin() -> str:
    """The Aggie server's origin for the browser's connect-src (https + wss)."""
    url = live_backend_url()
    m = re.match(r"^(https?)://([^/]+)", url)
    if not m:
        return ""
    ws = "wss" if m.group(1) == "https" else "ws"
    return f"{m.group(1)}://{m.group(2)} {ws}://{m.group(2)}"


# ── text chat ───────────────────────────────────────────────────────────────
_THINK = re.compile(r"<think>.*?</think>", re.S)


def chat_provider() -> str:
    return "groq" if _env("GROQ_API_KEY") else "ollama"


def _groq_payload(model: str, messages: list, stream: bool = False) -> dict:
    payload = {"model": model, "messages": messages, "temperature": 0.6, "max_tokens": 900, "stream": stream}
    if model.startswith("openai/gpt-oss"):
        payload["reasoning_effort"] = "low"
        payload["max_tokens"] += 256
    elif model.startswith("qwen/"):
        payload["reasoning_effort"] = "none"
    return payload


_STREAM_CLIENT: httpx.AsyncClient | None = None


def _get_stream_client() -> httpx.AsyncClient:
    global _STREAM_CLIENT
    if _STREAM_CLIENT is None or _STREAM_CLIENT.is_closed:
        _STREAM_CLIENT = httpx.AsyncClient(timeout=45, limits=httpx.Limits(max_keepalive_connections=10, max_connections=20))
    return _STREAM_CLIENT


async def stream_groq(system: str, messages: list, fast: bool = False):
    """Async generator yielding text deltas from Groq as they arrive."""
    key = _env("GROQ_API_KEY")
    if not key:
        return
    primary = _env("GROQ_MODEL", "qwen/qwen3.8-27b")
    models = [primary] + [
        m.strip() for m in _env("GROQ_FALLBACK_MODELS", "openai/gpt-oss-120b,openai/gpt-oss-20b").split(",") if m.strip()]
    convo = [{"role": "system", "content": system}] + [
        {"role": m["role"], "content": str(m["content"])[:6000]} for m in messages if m.get("role") in ("user", "assistant")]
    client = _get_stream_client()
    max_tok = int(_env("LLM_MAX_TOKENS", "260") or "260")
    for model in dict.fromkeys(models):
        try:
            payload = _groq_payload(model, convo, stream=True)
            if fast:
                payload["max_tokens"] = max_tok
            async with client.stream(
                "POST",
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {key}"},
                json=payload,
            ) as r:
                if r.status_code in (429, 500, 502, 503, 504, 404, 400):
                    continue
                if r.status_code != 200:
                    return
                in_think = False
                buf = ""
                async for line in r.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    raw = line[5:].strip()
                    if raw == "[DONE]":
                        break
                    try:
                        chunk = json.loads(raw)
                        delta = chunk["choices"][0]["delta"].get("content") or ""
                    except Exception:
                        continue
                    if not delta:
                        continue
                    buf += delta
                    if "<think>" in buf and "</think>" not in buf:
                        in_think = True
                        continue
                    if in_think:
                        if "</think>" in buf:
                            buf = _THINK.sub("", buf)
                            in_think = False
                        else:
                            continue
                    else:
                        buf = _THINK.sub("", buf)
                    if buf:
                        yield buf
                        buf = ""
                if buf:
                    cleaned = _THINK.sub("", buf)
                    if cleaned:
                        yield cleaned
                return
        except httpx.HTTPError:
            continue


async def call_groq(system: str, messages: list) -> tuple[str | None, str]:
    key = _env("GROQ_API_KEY")
    if not key:
        return None, "not_configured"
    models = [_env("GROQ_MODEL", "qwen/qwen3.8-27b")] + [
        m.strip() for m in _env("GROQ_FALLBACK_MODELS", "openai/gpt-oss-120b,openai/gpt-oss-20b").split(",") if m.strip()]
    convo = [{"role": "system", "content": system}] + [
        {"role": m["role"], "content": str(m["content"])[:6000]} for m in messages if m.get("role") in ("user", "assistant")]
    last_error = "error"
    async with httpx.AsyncClient(timeout=45) as client:
        for model in dict.fromkeys(models):
            try:
                r = await client.post("https://api.groq.com/openai/v1/chat/completions",
                                      headers={"Authorization": f"Bearer {key}"}, json=_groq_payload(model, convo))
            except httpx.HTTPError as e:
                last_error = type(e).__name__
                continue
            if r.status_code in (429, 500, 502, 503, 504, 404, 400):
                last_error = f"HTTP {r.status_code}"
                continue
            if r.status_code != 200:
                return None, f"HTTP {r.status_code}"
            text = r.json()["choices"][0]["message"].get("content") or ""
            text = _THINK.sub("", text).strip()
            if text:
                return text, "groq"
    return None, last_error


async def call_ollama(system: str, messages: list) -> tuple[str | None, str]:
    prompt = system + "\n\n"
    for m in messages:
        role = "Student" if m["role"] == "user" else "Prof. TarvyX"
        prompt += f"{role}: {m['content']}\n\n"
    prompt += "Prof. TarvyX:"
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            r = await client.post(f"{_env('OLLAMA_URL', 'http://localhost:11434')}/api/generate",
                                  json={"model": _env("OLLAMA_MODEL", "qwen2.5-coder:7b"), "prompt": prompt, "stream": False})
            if r.status_code == 200:
                return (r.json().get("response") or "").strip() or None, "ollama"
    except Exception:
        pass
    return None, "error"


async def chat(system: str, messages: list) -> tuple[str | None, str]:
    """Groq first (when configured), then local Ollama."""
    reply, source = await call_groq(system, messages)
    if reply:
        return reply, source
    return await call_ollama(system, messages)


async def chat_health() -> dict:
    if chat_provider() == "groq":
        return {"ok": True, "provider": "groq", "detail": f"Groq ({_env('GROQ_MODEL', 'qwen/qwen3.8-27b')})"}
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            r = await client.get(f"{_env('OLLAMA_URL', 'http://localhost:11434')}/api/tags")
        if r.status_code == 200:
            return {"ok": True, "provider": "ollama", "detail": "Ollama on this computer"}
    except Exception:
        pass
    return {"ok": False, "provider": "ollama",
            "detail": "No AI for the chat: add GROQ_API_KEY (works everywhere) or run Ollama locally."}
