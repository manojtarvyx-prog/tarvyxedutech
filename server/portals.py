"""One TarvyX deployment, four portal addresses.

With PORTAL_BASE_DOMAIN set (e.g. tarvyxedutech.tarvyxmindsystems.com) the app answers on

    student.<base>   Student Portal   (the default)
    teacher.<base>   Teacher Portal
    parent.<base>    Parent Portal
    admin.<base>     Admin Portal

Each address opens its own portal, and a page that belongs to another portal is sent
to that portal's address (e.g. /admin on the student address -> admin.<base>/admin).
Sign-ins stay separate: each portal's session cookie belongs to its own address.

Without PORTAL_BASE_DOMAIN (your PC, the *.vercel.app address) nothing changes:
every portal works on one address, as before.
"""
from __future__ import annotations

import os
from urllib.parse import parse_qs

from starlette.responses import JSONResponse, RedirectResponse
from starlette.types import ASGIApp, Receive, Scope, Send

ROLES = ("student", "teacher", "parent", "admin")
DEFAULT_ROLE = "student"

# Where "/" takes you on each portal address. Each page sends a signed-out visitor to
# that portal's sign-in page.
LANDING = {
    "student": "/dashboard",
    "teacher": "/teacher/studio",
    "parent": "/parent/dashboard",
    "admin": "/admin",
}

# Paths every portal uses (styles, the live class page, sign-in codes, password reset...)
SHARED_PREFIXES = (
    "/static/", "/aggie", "/favicon.ico", "/healthz", "/internal/", "/api/",
    "/account/", "/forgot-password", "/verify-otp", "/logout", "/robots.txt",
)


def base_domain() -> str:
    value = (os.environ.get("PORTAL_BASE_DOMAIN") or "").strip().lower()
    return value.removeprefix("https://").removeprefix("http://").strip("/")


def enabled() -> bool:
    return bool(base_domain())


def host_for(role: str) -> str:
    return f"{role}.{base_domain()}"


def scheme() -> str:
    # https in production; PORTAL_SCHEME=http only for testing without certificates.
    return "http" if (os.environ.get("PORTAL_SCHEME") or "").strip().lower() == "http" else "https"


def url_for(role: str, path: str = "/") -> str:
    """https://teacher.<base>/teacher/login"""
    return f"{scheme()}://{host_for(role)}{path if path.startswith('/') else '/' + path}"


def role_for_path(path: str) -> str | None:
    """The portal a page belongs to; None for shared paths."""
    if path == "/":
        return None
    if path.startswith(SHARED_PREFIXES):
        return None
    for role in ("admin", "teacher", "parent"):
        if path == f"/{role}" or path.startswith(f"/{role}/"):
            return role
    return "student"


def role_for_host(host: str) -> str | None:
    """'admin.<base>' -> 'admin'; any other address -> None."""
    base = base_domain()
    host = (host or "").split(":")[0].strip().lower().rstrip(".")
    if not base or not host.endswith("." + base):
        return None
    sub = host[: -len(base) - 1]
    return sub if sub in ROLES else None


def portal_url(path: str) -> str:
    """Full address of a page on the portal it belongs to (used for links in emails).
    Returns the path unchanged when portal addresses are not configured."""
    if not enabled() or not path.startswith("/"):
        return path
    role = role_for_path(path.split("?")[0])
    if role is None:  # shared page (e.g. password reset): use the portal it is for
        asked = parse_qs(path.split("?", 1)[1]).get("role", [""])[0] if "?" in path else ""
        role = asked if asked in ROLES else DEFAULT_ROLE
    return url_for(role, path)


class PortalHostMiddleware:
    """Sends each request to the right portal address (see the module docstring)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not enabled():
            await self.app(scope, receive, send)
            return
        headers = dict(scope.get("headers") or [])
        host = (headers.get(b"x-forwarded-host") or headers.get(b"host") or b"").decode("latin-1")
        here = role_for_host(host.split(",")[0])
        if here is None:  # the *.vercel.app address, localhost, ...: unchanged
            await self.app(scope, receive, send)
            return

        path = scope.get("path") or "/"
        query = (scope.get("query_string") or b"").decode("latin-1")
        method = scope.get("method", "GET")
        target = None

        if path == "/":
            target = LANDING[here] + (f"?{query}" if query else "")
        elif path == "/forgot-password" and method == "GET" and here in ("teacher", "parent") \
                and "role" not in parse_qs(query):
            # Password reset opened from a teacher/parent address is for that portal.
            target = f"/forgot-password?role={here}" + (f"&{query}" if query else "")
        else:
            owner = role_for_path(path)
            if owner and owner != here:
                target = url_for(owner, path) + (f"?{query}" if query else "")

        if target is None:
            await self.app(scope, receive, send)
            return
        # For SPA fetch requests, return a JSON redirect hint instead of a cross-origin
        # 302 so the browser navigates the top-level window without CORS failures.
        if target.startswith("http") and headers.get(b"x-tarvyx-spa") == b"1":
            await JSONResponse({"redirect": target}, headers={"Cache-Control": "no-store"})(scope, receive, send)
            return
        # 307 keeps a form's POST intact; plain page visits use a normal redirect.
        status = 302 if method in ("GET", "HEAD") else 307
        await RedirectResponse(target, status_code=status)(scope, receive, send)
