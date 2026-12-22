"""Checks for portals.py (run: python tests_portals.py)."""
import os

os.environ["PORTAL_BASE_DOMAIN"] = "tarvyxedutech.tarvyxmindsystems.com"
os.environ.pop("PORTAL_SCHEME", None)
import portals  # noqa: E402

B = "tarvyxedutech.tarvyxmindsystems.com"
assert portals.role_for_host(f"student.{B}") == "student"
assert portals.role_for_host(f"ADMIN.{B}:443") == "admin"
assert portals.role_for_host("tarvy-x-edu-hrwy.vercel.app") is None
assert portals.role_for_host(f"evil.{B}") is None
assert portals.role_for_host(f"student.{B}.evil.com") is None
assert portals.role_for_path("/admin") == "admin" and portals.role_for_path("/administer") == "student"
assert portals.role_for_path("/teacher/ptm") == "teacher" and portals.role_for_path("/parent/dashboard") == "parent"
assert portals.role_for_path("/static/css/app.css") is None and portals.role_for_path("/aggie/index.html") is None
assert portals.portal_url("/login") == f"https://student.{B}/login"
assert portals.portal_url("/teacher/login") == f"https://teacher.{B}/teacher/login"
assert portals.portal_url("/forgot-password?role=parent") == f"https://parent.{B}/forgot-password?role=parent"
os.environ["PORTAL_BASE_DOMAIN"] = ""
assert portals.portal_url("/teacher/login") == "/teacher/login" and not portals.enabled()
print("portals: all checks passed")
