"""Start the TarvyX web server.

    python server.py                        # http://127.0.0.1:8000 (this computer only), auto-reload
    python server.py --lan                  # whole office/home network: prints e.g. http://172.16.4.21:8000
    python server.py --host 172.16.4.21     # listen on one specific address of this computer
    python server.py --host 127.16.0.1      # any 127.x.x.x loopback address also works
    python server.py --port 9000            # another port
    python server.py --prod                 # production: no reload, several workers, secure cookies

Settings can also come from .env (see .env.example): HOST, PORT, WORKERS, SITE_URL,
COOKIE_SECURE, LOGIN_OTP_ENABLED, ...  Command-line flags win over .env.
"""
import argparse
import ipaddress
import os
import socket
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def load_env(path):
    """Read KEY=VALUE lines from .env without overriding real environment variables."""
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def lan_addresses():
    """IPv4 addresses of this computer on its networks (e.g. 172.16.x.x, 192.168.x.x, 10.x.x.x)."""
    found = []
    try:                                   # the address used for outgoing traffic (no packet is sent)
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            found.append(s.getsockname()[0])
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            found.append(info[4][0])
    except OSError:
        pass
    out = []
    for ip in found:
        if ip not in out and not ip.startswith("127.") and not ip.startswith("169.254."):
            out.append(ip)
    return out


def check_host(host):
    """Friendly error instead of a traceback when the address can't be used on this computer."""
    if host in ("0.0.0.0", "::", "localhost"):
        return
    try:
        ipaddress.ip_address(host)
    except ValueError:
        sys.exit(f"'{host}' is not an IP address. Examples: 127.0.0.1, 0.0.0.0, 172.16.4.21")
    try:
        with socket.socket(socket.AF_INET6 if ":" in host else socket.AF_INET) as s:
            s.bind((host, 0))
    except OSError:
        lan = ", ".join(lan_addresses()) or "none found"
        sys.exit(f"This computer doesn't have the address {host}.\n"
                 f"  Addresses it does have on your network: {lan}\n"
                 f"  Use one of those with --host, or --lan to listen on all of them.")


def main():
    os.chdir(HERE)
    if "--neon" in sys.argv:
        load_env(os.path.join(HERE, ".env.production"))
        if not os.getenv("DATABASE_URL", "").startswith(("postgresql://", "postgres://")):
            sys.exit("--neon requires a PostgreSQL DATABASE_URL")
    load_env(os.path.join(HERE, ".env"))
    load_env(os.path.join(os.path.dirname(HERE), ".env"))

    p = argparse.ArgumentParser(description="Run the TarvyX server")
    p.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"),
                   help="127.0.0.1 = this computer only, 0.0.0.0 = whole local network")
    p.add_argument("--lan", action="store_true", help="listen on every network address (same as --host 0.0.0.0)")
    p.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8000")))
    p.add_argument("--neon", action="store_true", help="Load server/.env.production and require PostgreSQL")
    p.add_argument("--prod", action="store_true", help="production mode (no auto-reload)")
    p.add_argument("--workers", type=int, default=int(os.environ.get("WORKERS", "1")),
                   help="worker processes in --prod mode")
    p.add_argument("--no-otp", action="store_true",
                   help="turn off the emailed 6-digit sign-in code (password only)")
    args = p.parse_args()

    if args.no_otp:
        os.environ["LOGIN_OTP_ENABLED"] = "0"
    if args.prod:
        os.environ.setdefault("APP_ENV", "production")

    try:
        import uvicorn
    except ImportError:
        sys.exit("uvicorn is not installed. Activate your virtual environment and run:\n"
                 "    pip install -r requirements.txt")

    if args.lan:
        args.host = "0.0.0.0"
    check_host(args.host)
    everywhere = args.host in ("0.0.0.0", "::")
    local_url = f"http://{'127.0.0.1' if everywhere else args.host}:{args.port}"
    lan_urls = [f"http://{ip}:{args.port}" for ip in lan_addresses()] if everywhere else []
    os.environ.setdefault("SITE_URL", (lan_urls or [local_url])[0])   # links inside emails

    try:
        sys.path.insert(0, HERE)
        import storage, email_utils
        db, mail = storage.describe(), ("on" if email_utils.email_configured() else "off (add SMTP_* to .env)")
    except Exception as e:                                             # still start; main.py reports details
        db, mail = f"(could not check: {e})", "?"

    print("\n  TarvyX Edutech")
    print(f"  This computer : {local_url}")
    for u in lan_urls:
        print(f"  Your network  : {u}")
    if everywhere and not lan_urls:
        print("  Your network  : no network address found (are you connected to Wi-Fi/LAN?)")
    print(f"  Database      : {db}")
    print(f"  Emails        : {mail}")
    if everywhere:
        print("  Windows may ask to allow Python through the firewall: choose Private networks.")
    print("  Press CTRL+C to stop.\n")

    if args.prod:
        uvicorn.run("main:app", host=args.host, port=args.port, workers=max(1, args.workers),
                    proxy_headers=True, forwarded_allow_ips=os.environ.get("FORWARDED_ALLOW_IPS", "127.0.0.1"),
                    server_header=False, log_level="info")
    else:
        uvicorn.run("main:app", host=args.host, port=args.port, reload=True,
                    reload_dirs=[HERE], server_header=False, log_level="info")


if __name__ == "__main__":
    main()
