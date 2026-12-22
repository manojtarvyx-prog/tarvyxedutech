# Split deployment

1. On the FastAPI host, deploy the repository including client/templates and client/static. Keep uploads on persistent storage. Install Python dependencies with python -m pip install -r server/requirements.txt.
2. Use server/.env.production (ignored by Git) or server secrets. Set DATABASE_URL to the Neon pooled URL and DATABASE_URL_UNPOOLED to the matching direct URL. Set COOKIE_SECURE=1 and set both SITE_URL and TRUSTED_ORIGINS to your exact HTTPS frontend origin. Keep database credentials off Vercel. Rotate exposed credentials before launch.
3. Back up Neon first. Startup automatically applies pending schema migrations. Local SQLite data and local master accounts do not transfer. Run python server/server.py --prod --neon --host 0.0.0.0 behind HTTPS. PORT defaults to 8000. Verify /healthz. Use a single worker for first startup.
4. Import the repository in Vercel with Root Directory client and framework Other. Leave output directory and build command overrides disabled. Set BACKEND_URL to the HTTPS backend origin without a path. Leave VITE_API_BASE_URL unset. Redeploy after changing BACKEND_URL. The build generates .vercel/output with same-origin proxy routes for API requests, forms, and SPA data.
5. Verify /healthz through the frontend, sign in, reload /admin/students, and test file uploads and downloads. Schedule backups separately on the backend. The repository root Vercel config is for the legacy combined deployment only.

For local SQLite development omit --neon and keep DATABASE_URL out of the ordinary .env and shell environment.
