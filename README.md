# TarvyX

A FastAPI + SQLite education platform with four portals (Student, Teacher, Admin and Parent) served from one backend and one database (`tarvyx.db`).

## Run it in VS Code (Windows)

Open the project folder (**File → Open Folder**), then open a terminal (**Ctrl + `**):

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r server\requirements.txt
python server\server.py
```

Open **http://127.0.0.1:8000**. The server restarts by itself whenever you save a `.py` file. Press **Ctrl + C** to stop it.

macOS / Linux: use `source .venv/bin/activate` instead of the second line.

> If PowerShell says *running scripts is disabled*, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.
> Then in VS Code: **Ctrl + Shift + P → Python: Select Interpreter → `.venv`**.

### `server.py` options

| Command | What it does |
|---|---|
| `python server.py` | your computer only: `http://127.0.0.1:8000`, auto-reload |
| `python server.py --lan` | the whole office/home network. It prints the address to share, e.g. `http://172.16.4.21:8000` |
| `python server.py --host 172.16.4.21` | listen on one specific address of this computer (it tells you if the computer doesn't have it) |
| `python server.py --host 127.16.0.1` | any `127.x.x.x` loopback address also works (this computer only) |
| `python server.py --port 9000` | another port |
| `python server.py --no-otp` | sign in with password only (no emailed 6-digit code) |
| `python server.py --prod --workers 2` | production mode (no reload) |

To make a choice permanent, put `HOST=` and `PORT=` in `.env`, for example `HOST=0.0.0.0` and `PORT=8000`.
On start, the server prints the addresses, which database it's using and whether email is on.
With `--lan`, Windows may ask to allow Python through the firewall. Choose **Private networks**.

## Adding students, teachers and parents (Admin panel)

1. Open **Admin → Students / Teachers / Parents** and fill in the **Add** form.
2. Leave **Temporary password** blank to generate one, or press **Generate**. If you type your own, it must be at least 8 characters with letters and numbers.
3. When email is set up, the user ID and temporary password are **emailed automatically** the moment you press **Create**. The form shows whether email is on.
4. After you press **Create**, a card shows the **user ID** (for example `STU-2026-0014`), email, temporary password and sign-in link. Use **Copy all** or **Print slip**. The password is shown only once.
5. The person signs in with **either the user ID or the email**, and is asked to **choose their own password** straight away.

User IDs are permanent and assigned automatically:

| Role | Example |
|---|---|
| Student | `STU-2026-0001` |
| Teacher | `TCH-2026-0001` |
| Parent | `PAR-2026-0001` |
| Admin | `ADM-2026-0001` |

A reset with **Set & Email** works the same way: the person is emailed a temporary password and must change it at their next sign-in.

## Managing accounts: `manage.py`

```powershell
python manage.py list                                   # every account
python manage.py set-password admin sahera.s.admin@tarvyxmindsystems.com
python manage.py set-password student STU-2026-0002 --generate   # user ID or email; must change at sign-in
python manage.py create-user teacher --name "Priya Rao" --email priya@school.com --subject Maths
python manage.py create-user admin --name "Ravi" --email ravi@tms.com --grant
python manage.py disable teacher priya@school.com       # / enable
python manage.py grant-admin ravi@tms.com               # / revoke-admin
python manage.py backup                                 # copy of tarvyx.db in backups/
python manage.py check                                  # integrity check + counts
python manage.py logout-all                             # sign everyone out (restart server after)
```

Run `python manage.py --help` for everything.

## Adding admins: `add_admin.py`

A safe replacement for the old `Addadmin.py`. It contains no passwords: it generates a strong temporary one, shows it once, and the admin must choose their own at first sign-in.

```powershell
python add_admin.py                      # asks for name, email, designation, access
python add_admin.py --name "Ravi Kumar" --email ravi@tarvyxmindsystems.com --grant
python add_admin.py --email agishan.j.admin@techmindsystems.com --grant-only   # turn access on
python add_admin.py --list
```

## Student database: `student_db.py`

Bulk-add students (with their parents and classes) from Excel, export the student list, or see a summary.

```powershell
python student_db.py template            # creates students_template.csv - fill it in Excel, save as CSV
python student_db.py import students.csv --dry-run    # check the file first, changes nothing
python student_db.py import students.csv              # create the accounts
python student_db.py import students.csv --send-email # ...and email each person their user ID + password
python student_db.py export              # all students -> students_export_<date>.csv (no passwords)
python student_db.py report              # counts by grade, status and class
```

Columns: `full_name, email, grade, dob, parent_name, parent_email, parent_phone, class` (only the first two are required).

For each row, the import:
* creates the student with a user ID (STU-…) and a temporary password;
* creates the parent (or reuses an existing one) and links them;
* enrols the student in the class if a class with that name exists.

Existing emails are skipped, never overwritten. The new user IDs and passwords are saved in `new_accounts_<date>.csv`. Hand them out, then delete that file. Git and Vercel already ignore it.

## Migrations: `migrate.py`

The app migrates its database automatically on every start. Use this to do it by hand, check, or move data:

```powershell
python migrate.py --status               # which database, schema version, row counts
python migrate.py                        # bring it up to date (backs up tarvyx.db first)
python migrate.py --backup
python migrate.py --to-cloud --url "postgresql://..." --replace   # same as manage.py push-to-cloud
```

**`manage.py`, `add_admin.py`, `student_db.py` and `migrate.py` all work on either database:**
* **Your PC's `tarvyx.db`:** the default.
* **The live Neon database:** when `DATABASE_URL` is set, either in the terminal or in `.env`.

## Merging databases: `merge.py`

Copies the records from one TarvyX database into another without breaking any links.

```powershell
python merge.py tarvyx_backup_before_wipe_20261107_001406.db            # preview only
python merge.py tarvyx_backup_before_wipe_20261107_001406.db --apply --uploads-from uploads_backup_before_wipe_20261107_001406
```

* People are matched by email: existing accounts keep their passwords, and new people are added.
* Everything else gets new IDs, and every link (student, class, teacher, and so on) is rewritten to match.
* Running it twice does not create duplicates.
* A backup of the target is saved in `backups/` before anything changes.
* Stop the server while merging.

## Deploy to Vercel (Neon database + Vercel Blob)

Vercel runs the app as a serverless function. Its disk is read-only and wiped between requests, so the data lives in two cloud stores that Vercel creates for you:

* **Database: Neon PostgreSQL.** The app sees `DATABASE_URL` (or `POSTGRES_URL`), connects with `psycopg`, and creates and updates all tables by itself on start. You don't run any SQL.
* **Uploaded files: Vercel Blob (private).** Homework, projects, resources and payslips go to Blob. The database keeps only each file's path, and the app streams files to signed-in users after its usual access checks. Nobody can open a file by guessing its link.
* **A secret key: `TARVYX_SECRET`.** Sign-ins stay valid across deployments.
* **On your PC nothing changes.** Without these variables the app uses `tarvyx.db` and `static/uploads/`.
* **Moving later (e.g. to Hostinger)** is simple: it's standard PostgreSQL, so you can copy Neon to any Postgres server with `pg_dump`.

### 1. Put the code on GitHub (private repository)

* Create a **private** repository on github.com and push this folder to it. In VS Code: Source Control → *Publish to GitHub* → choose **private**.
* `.gitignore` already keeps `.env`, `*.db`, backups and uploads out of Git. Never commit them.

### 2. Create the Vercel project

* On vercel.com go to **Add New → Project** and import the repository.
* Vercel detects FastAPI by itself, and `pyproject.toml` tells it the app is `main:app`.
* The first deployment fails with *"TarvyX on Vercel needs a cloud database"*. That's expected; steps 3–5 fix it.

### 3. Add the Neon database

* In the project, open **Storage → Create Database → Neon**.
* Choose the region **AWS Asia Pacific (Mumbai)** to match the app's `bom1` region, then **Connect** it to the project.
* This adds `DATABASE_URL`, `POSTGRES_URL` and related variables automatically.

### 4. Add the Blob store (for uploaded files)

* Open **Storage → Create → Blob**, set access to **Private**, and connect it to the project.
* This adds `BLOB_READ_WRITE_TOKEN` automatically.

### 5. Add the secret key

* Make a random key on your PC:

  ```powershell
  python -c "import secrets; print(secrets.token_hex(32))"
  ```

* In **Settings → Environment Variables**, add `TARVYX_SECRET` with that value for all environments.

### 6. Copy your data and files to the cloud (from your PC, once)

* In **Settings → Environment Variables**, reveal and copy `DATABASE_URL` and `BLOB_READ_WRITE_TOKEN`.
* In VS Code, with your venv active, run:

  ```powershell
  pip install "psycopg[binary]" vercel-blob
  python manage.py push-to-cloud --url "postgresql://...neon.tech/neondb?sslmode=require" --blob-token "vercel_blob_rw_..."
  ```

* This creates the tables in Neon, copies every row from `tarvyx.db`, and uploads every file in `static/uploads/` to Blob. It lists each table as it goes.
* If Neon already has accounts, it stops; add `--replace` to wipe the database and copy again.
* Your local `tarvyx.db` is only read, never changed.
* Optional: to start with an empty site instead, skip this step. The tables are created on the first visit, and a Master Admin password is printed once in the Vercel logs (**Deployments → Logs**).

### 7. Redeploy and check it

* Go to **Deployments → ⋯ (latest) → Redeploy**.
* Open `https://<your-project>.vercel.app/healthz`. You should see:
  * `"status":"ok"`
  * `"database":"PostgreSQL (Neon)"`
  * `"uploads":"vercel-blob"`
  * your account counts
* Then sign in at `/admin/login`.
* No email settings are needed. Without them, the 6-digit email sign-in code switches off automatically, and secure cookies switch on automatically over HTTPS.

### 8. After it's live

* Sign in as admin and **change both Master Admin passwords** (Admin → Change Password).
* To manage the cloud database from your PC, put the connection string in the terminal first; every `manage.py` command then works on Neon:

  ```powershell
  $env:DATABASE_URL="postgresql://..."; python manage.py list
  ```

* To add a custom domain, use Vercel → **Settings → Domains**.
* Backups: Neon keeps a restore history. Use the Neon console (**Branches / Restore**).

### Limits on Vercel

* **Uploads:** at most **4 MB** each, because of Vercel's request limit.
* **AI Tutor:** it needs a local Ollama, so it shows as offline on Vercel.
* **Speed:** the first request after a quiet period can take a few seconds. Both the function and Neon "wake up".
* **Sign-in lockout:** it's counted per server instance, so it's a little weaker than on a single server.

A small VPS running `python server.py --prod` has none of these limits. It can use the same Neon database by setting `DATABASE_URL`.

## Emails (sent automatically)

Once SMTP is set up, TarvyX sends branded emails (with a plain-text copy) by itself:

| When | Email |
|---|---|
| An admin creates a student, teacher, parent or admin (website, `manage.py`, `add_admin.py`, `student_db.py import`) | **Welcome**: user ID, temporary password, sign-in button |
| An admin resets someone's password (website or `manage.py set-password`) | **Password reset**: new temporary password |
| Someone changes their own password (first sign-in, Forgot password, profile, Admin > Change Password) | **Security notice**: "your password was changed", with what to do if it wasn't them |
| Sign-in, Forgot password, confirming a change | **Verification code** |
| Sign-in email changed | **Security notice** to the old address |

Set these in `.env` on your PC, or in Vercel under **Settings → Environment Variables**, then restart or redeploy:

```
SMTP_HOST=smtp.zoho.in          # or smtp.gmail.com, smtp.office365.com ...
SMTP_PORT=587                   # 465 also works
SMTP_USER=you@yourdomain.com
SMTP_PASS=your-app-password
SMTP_FROM_EMAIL=no-reply@yourdomain.com
SMTP_FROM_NAME=TarvyX Edutech
SITE_URL=https://tarvy-x-edu-hrwy.vercel.app   # address used in the email buttons
```

Check it in **Admin → System & Backups → Send me a test email**. Until email is set up, nothing is sent: the details are shown to copy or print, and codes appear in the server terminal. Times in emails are in IST (`APP_TIMEZONE_OFFSET=+05:30`).

## PostgreSQL on your PC

The live site uses Neon (PostgreSQL). To use PostgreSQL on your PC too, instead of the `tarvyx.db` file:

1. Install **PostgreSQL 17** from postgresql.org (Windows installer). Remember the password you give the `postgres` user. Keep port 5432.
2. Copy your data into it. This creates the `tarvyx` database for you:

   ```powershell
   python migrate.py --to-postgres --url "postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/tarvyx"
   ```

3. Add this line to `.env`:

   ```
   DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/tarvyx
   ```

4. Run `python server.py`. It prints `Database : PostgreSQL (127.0.0.1)`. Every tool (`manage.py`, `migrate.py`, `student_db.py`, `add_admin.py`, `backup.py`) now uses it too.

To work on the **live Neon database** from your PC instead, use Neon's `DATABASE_URL` in `.env`, but remember that's real data. Remove the line to go back to `tarvyx.db`.

## Automatic backups: Google Cloud SQL + AWS (S3 / Athena)

Every backup run copies everything to each destination you set up:

| Destination | What you get |
|---|---|
| **Google Cloud SQL** (PostgreSQL) | A full, ready-to-use copy of every table, refreshed each run, plus the complete change log |
| **AWS S3 + Athena** | A dated snapshot of every table (`s3://BUCKET/tarvyx/tables/<table>/dt=YYYY-MM-DD/`), the change log, and every uploaded file. Athena tables are created for you, so you can query any day with SQL |

**Change log ("everything that happened").** On PostgreSQL, a trigger records every add, edit and delete in the app: when, which table, which row, and the data, with passwords removed. It goes into both backups. After it is backed up, entries older than 90 days are trimmed from the main database to keep it small (`CHANGE_LOG_KEEP_DAYS`).

**When backups run:**
* **On Vercel:** every night at about 02:00 IST (Vercel Cron, set in `vercel.json`).
* **On a PC or server:** every 24 hours while `server.py` runs (`BACKUP_INTERVAL_HOURS`).
* **Any time:** **Admin → System & Backups → Back up now**, or `python backup.py`.

The **System & Backups** page shows what is connected, every run (OK or failed, and why) and the latest changes. Only Master Admins can open it.

### Set up Google Cloud SQL

1. In console.cloud.google.com, create a project. Then go to **SQL → Create instance → PostgreSQL**:
   * Edition **Enterprise**, preset **Sandbox** or **Development** (smallest)
   * Region **asia-south1 (Mumbai)**
   * Set a strong password for the `postgres` user
2. Open the instance and create the database: **Databases → Create database** named `tarvyx_backup`.
3. **Connections → Networking**: keep **Public IP** on and add an authorized network.
   * Vercel has no fixed IP address, so enter `0.0.0.0/0`. The strong password and SSL (step 4) protect it.
   * For a PC or server with a fixed IP, enter only that IP.
4. **Connections → Security**: choose **Allow only SSL connections**.
5. Copy the instance's **Public IP address**, then add this variable to Vercel (and `.env` if you back up from your PC):

   ```
   BACKUP_GCP_SQL_URL=postgresql://postgres:YOUR_PASSWORD@PUBLIC_IP:5432/tarvyx_backup?sslmode=require
   ```

6. Optional, for extra safety: under **Backups**, turn on automated daily backups and point-in-time recovery in Cloud SQL itself.

### Set up AWS S3 + Athena

1. **S3 → Create bucket**:
   * Name: for example `tarvyx-backup-yourname`
   * Region: **ap-south-1 (Mumbai)**
   * Keep **Block all public access** ON
   * Turn on **Bucket Versioning**, so an old copy is never lost
2. **IAM → Users → Create user** `tarvyx-backup`. Attach a policy that allows:
   * `s3:PutObject`, `s3:GetObject`, `s3:ListBucket` on that bucket
   * `athena:StartQueryExecution`, `athena:GetQueryExecution`
   * `glue:CreateDatabase`, `glue:GetDatabase`, `glue:CreateTable`, `glue:DeleteTable`, `glue:GetTable`

   AWS's ready-made **AmazonAthenaFullAccess** policy plus S3 access to that bucket also works.
3. Open the user → **Security credentials → Create access key** (choose "Application running outside AWS").
4. Add these variables to Vercel (and `.env` if you back up from your PC):

   ```
   BACKUP_S3_BUCKET=tarvyx-backup-yourname
   AWS_ACCESS_KEY_ID=AKIA...
   AWS_SECRET_ACCESS_KEY=...
   AWS_REGION=ap-south-1
   ```

   Optional: `BACKUP_S3_PREFIX` (default `tarvyx`), `BACKUP_ATHENA_DATABASE` (default `tarvyx_backup`), `BACKUP_ATHENA_OUTPUT` (default `s3://BUCKET/athena-results/`).
5. After the first backup, open **Athena** (region Mumbai), pick the database `tarvyx_backup`, and try:

   ```sql
   SELECT member_id, full_name, email FROM students WHERE dt = '2026-11-25';
   SELECT changed_at, table_name, operation, row_id FROM change_log ORDER BY changed_at DESC LIMIT 50;
   ```

### Turn on the nightly run in Vercel

1. Add a variable `CRON_SECRET` with a long random value. Make one with `python -c "import secrets; print(secrets.token_hex(32))"`. Vercel sends it with each nightly call, and the app refuses calls without it.
2. Redeploy. **Settings → Cron Jobs** now lists `/internal/backup`.
3. Open **Admin → System & Backups** and press **Back up now** once to check that both destinations show **ok**.

Command line:

```powershell
python backup.py            # back up now
python backup.py --status   # what's connected + recent runs
python backup.py --only gcp # or --only aws
```

## Security

* **Passwords:** PBKDF2-SHA256 with 260,000 iterations. Passwords are never stored or shown in plain text.
* **Sessions:** signed cookies that expire after 7 days (12 hours for admins). They are bound to the password, so changing a password signs out every other device. Cookies are `HttpOnly` and `SameSite=Lax`, and they get the `Secure` flag automatically over HTTPS.
* **Brute-force protection:** sign-in pauses after 8 failed attempts in 15 minutes. Sign-in codes allow 5 tries.
* **Cross-site request forgery:** forms must come from this site.
* **Security headers:** Content-Security-Policy, clickjacking protection, no MIME sniffing, a referrer policy, and HSTS over HTTPS.
* **Uploads:** files need a signed-in session, payslips are visible to admins and teachers only, uploads are limited to 25 MB, and file types are checked.
* **Demo accounts:** these have publicly known passwords, so they are only created when `SEED_DEMO_DATA=1` is set (on an empty database).
* **API explorer:** `/docs` and `/openapi.json` are disabled.
* **Never commit `.env` or `tarvyx.db`.** Both are listed in `.gitignore`.

All of these can be tuned in `.env` (see `.env.example`).

## Project structure

```
main.py                    root Vercel / uvicorn entrypoint shim (-> server/main.py)
vercel.json, pyproject.toml, .vercelignore, .python-version   Vercel deployment config

server/
  server.py                start the app
  main.py                  all routes
  database.py              schema, migrations, optional demo seed
  storage.py               picks the database (SQLite file or Neon) and file store (disk or Vercel Blob)
  pgcompat.py              lets the SQLite-style queries run on PostgreSQL (Neon, local, Cloud SQL)
  security.py              security middleware (headers, CSRF, throttling, private uploads)
  portals.py               one deployment, four portal addresses (student/teacher/parent/admin)
  ai_tutor.py              AI Tutor: Groq/Ollama chat
  teacher_studio.py        Teaching Studio JSON API + shell serving
  icons.py                 line icons (Lucide, ISC licence) + brand_icon() for the 3D illustrations
  email_utils.py           branded emails: welcome, password reset, security notices, codes
  manage.py                account & database admin commands
  merge.py                 merge another TarvyX database into this one
  add_admin.py             add an admin / grant Admin Portal access (no passwords in code)
  student_db.py            bulk import / export / report of students (+ parents, classes)
  migrate.py               database migrations, status, backup, copy to Neon / local PostgreSQL
  backup.py                automatic backups to Google Cloud SQL and AWS S3 + Athena, change log
  restore.py               restore from a backup .zip or tarvyx.db
  requirements.txt         Python dependencies
  tarvyx.db                local SQLite database

client/
  templates/               Jinja2 pages (_layout / _admin_layout / _parent_layout / _teacher_sidebar / _auth_layout are the shells)
  static/css/              tokens.css (colours, fonts) + theme.css (components, responsive layout) + app.css
  static/js/               shell.js (mobile menu, theme), icons.js, vendor/ (Chart.js, GSAP)
  studio/web/              Teaching Studio React + Vite source
  studio/shell.html        built Teaching Studio page shell
  public/teacher/studio/   built Teaching Studio static assets
  src/assets/              course icon assets
```

## Design

* **Colours:** TarvyX violet (`#7C3AED` → `#A855F7`) with amber and orange accents, plus the deep navy-violet hero. The sidebar is white with the violet active pill. Light and dark mode follow the device setting and can be switched with the moon/sun button.
* **Fonts:** Syne for the TarvyX wordmark, Plus Jakarta Sans for headings and numbers, and Inter for body text.
* **Icons:**
  * Line icons for navigation, buttons and small inline spots. No emoji.
  * The original 3D violet/amber illustrations for showcase spots: stat cards, game tiles and course badges.
* **Mascot:** the fox appears on every sign-in screen and on the student dashboard.
* **Layout:** responsive at every size. Phones and tablets below 1024 px get a slide-in menu (the ☰ button). Wide tables scroll inside their card.
* **Rebranding:** brand colours are set in one place, at the top of `static/css/tokens.css`.

## Portal addresses (student / teacher / parent / admin)

One deployment answers on four addresses; the student portal is the default:

| Address | Opens |
|---|---|
| https://student.tarvyxedutech.tarvyxmindsystems.com | Student Portal |
| https://teacher.tarvyxedutech.tarvyxmindsystems.com | Teacher Portal |
| https://parent.tarvyxedutech.tarvyxmindsystems.com | Parent Portal |
| https://admin.tarvyxedutech.tarvyxmindsystems.com | Admin Portal |

Switch it on with one setting in Vercel (TarvyX project > Settings > Environment Variables):

```
PORTAL_BASE_DOMAIN=tarvyxedutech.tarvyxmindsystems.com
SITE_URL=https://student.tarvyxedutech.tarvyxmindsystems.com
```

then add the four addresses under Settings > Domains and redeploy. What it does (`portals.py`):

* Each address opens its own portal; `/` goes to that portal's home (or its sign-in page).
* A page that belongs to another portal moves to that portal's address
  (e.g. `/admin` on the student address opens `admin.../admin`).
* Each portal keeps its own sign-in (cookies belong to one address).
* Welcome, password-reset and security emails link to the right portal's address.
* Admin > System > **Portal addresses** shows the four addresses when it is on.
* The `*.vercel.app` address and your PC keep working as one address with every portal.

The Aggie server must allow the student address: in the Aggie project set
`ALLOWED_ORIGINS=https://student.tarvyxedutech.tarvyxmindsystems.com,https://tarvy-x-edu-hrwy.vercel.app`.

## AI Tutor (Chat + Live class with Aggie)

Students open **AI Tutor** in the student portal and pick one of two modes:

| Mode | What it is | Needs |
|---|---|---|
| **Chat** | Typed questions, answers with formulas and code | `GROQ_API_KEY` (or a local Ollama) |
| **Live class** | Aggie, a 3D teacher who listens, talks back and writes on a board | The Aggie server (below) |

Both modes save to the same history, so a live class shows up under *Recent* with the label "Aggie · live class", and earns XP (5 per answered question, at most 100 a day).

### Chat

Set `GROQ_API_KEY` (free at console.groq.com). Without it, the app uses Ollama on your PC if it is running (`ollama serve`, `ollama pull qwen2.5:7b`, then `OLLAMA_MODEL=qwen2.5:7b`).

### Live class: how it fits together

```
Student browser ──> TarvyX (Vercel project 1)        page, login, history, XP
       │               │ signs a 10-minute pass for this student
       └── WebSocket ─> Aggie server (Vercel project 2)   voice, LLM, speech
```

* The live class page is already built into `public/aggie/` and is served by TarvyX itself.
* The **Aggie server** (`aggie/server`) is a second Vercel project from the same GitHub repository. Vercel Functions serve WebSockets (public beta since 2026), including FastAPI.
* TarvyX and the Aggie server share one secret (`AGGIE_SHARED_SECRET`). TarvyX signs a short pass with the student's id, name, class and topic; the Aggie server refuses any connection without a valid pass. No passwords or database access go to the Aggie server.
* Vercel closes a WebSocket at the function's time limit (5 minutes). The class page renews the connection a little before that, while it's the student's turn, and hands the recent conversation to the new connection, so students don't notice and Aggie doesn't forget. If a connection drops in the middle of an answer anyway (network), the page reconnects by itself and the conversation is kept.

### Step 1: create the Aggie project on Vercel (about 10 minutes)

1. Make a secret: `python -c "import secrets; print(secrets.token_hex(32))"`. Keep it; it goes in both projects.
2. Vercel > **Add New > Project** > import the same GitHub repository (TarvyX_edu) again, then set:
   * Project name: e.g. `tarvyx-aggie`
   * **Root Directory: `aggie/server`** (click Edit next to Root Directory)
   * Application Preset: **FastAPI** (Vercel picks it by itself; `aggie/server/pyproject.toml` points it at `app/main.py`, the same way the TarvyX project points at `main.py`)
3. Environment Variables (before clicking Deploy):

   | Name | Value |
   |---|---|
   | `APP_ENV` | `production` |
   | `AGGIE_SHARED_SECRET` | the secret from step 1 |
   | `ALLOWED_ORIGINS` | `https://tarvy-x-edu-hrwy.vercel.app` (add your own domain too, comma separated) |
   | `GROQ_API_KEY` | your Groq key |
   | `LLM_PROVIDER` | `groq` |
   | `STT_PROVIDER` | `groq` |
   | `STT_FALLBACK` | `none` |
   | `TTS_PROVIDER` | `piper` (natural voice, included). `groq` uses Groq's voice instead (accept the Orpheus model terms in the Groq console first); `browser` uses the student's browser voice |
   | `SCHOOL_NAME` | `TarvyX Edutech` |

4. **Deploy**. When it's done, open `https://tarvyx-aggie.vercel.app/api/v1/health` (your project's address). It should answer `{"status":"ok",...}`.
5. Settings > **Functions**: make sure **Fluid Compute** is on (it is by default for new projects); WebSockets need it.

On a paid Vercel plan you can allow longer connections: set `maxDuration` for `app/main.py` in `aggie/server/vercel.json` (e.g. 800) and `AGGIE_MAX_CONNECTION_SECONDS` to the same number.

**Other hosts (optional):** the same folder also has a `Dockerfile`, so it runs on Render (Root directory `aggie/server`, Runtime Docker; at least the 0.5 CPU plan, the free 0.1 CPU is too slow for the voice), Google Cloud Run (`gcloud run deploy aggie --source . --memory 2Gi --timeout 3600 --session-affinity`) or any VM. There a connection lasts the whole class.

### Step 2: switch it on in TarvyX (Vercel project 1)

Vercel > TarvyX project > **Settings > Environment Variables**:

| Name | Value |
|---|---|
| `AGGIE_BACKEND_URL` | `https://tarvyx-aggie.vercel.app` (the Aggie project's address, no slash at the end) |
| `AGGIE_SHARED_SECRET` | the same secret as in the Aggie project |
| `GROQ_API_KEY` | your Groq key (for Chat mode) |

Redeploy. Then sign in as the master admin and open **Admin > System > AI Tutor**: it shows whether Chat and the live class are ready and whether the Aggie server answers. Students now see **Live class** as the first tab in AI Tutor.

Until these are set, the Live class tab says it is not switched on yet and Chat keeps working.

If you used Render before: change `AGGIE_BACKEND_URL` to the Vercel address, redeploy TarvyX, check a class works, then delete the Render service.

### Running the live class on your PC

```
cd aggie\server
python -m venv .venv && .venv\Scripts\activate
pip install -r requirements-full.txt
copy .env.example .env          # set GROQ_API_KEY and AGGIE_SHARED_SECRET
uvicorn app.main:app --port 8100
```

In TarvyX's `.env` set `AGGIE_BACKEND_URL=http://127.0.0.1:8100` and the same `AGGIE_SHARED_SECRET`, then `python server.py`. Kokoro voice files go in `aggie/server/models/tts/kokoro/` (see `aggie/README.md`); without them set `TTS_PROVIDER=piper` or the browser voice is used.

### Changing the live class page

The source is in `aggie/web` (React + Vite). After a change, rebuild it into `public/aggie`:

```
cd aggie/web
npm install
npm run build:tarvyx
```

Commit `public/aggie` with your change. Vercel serves it straight from the CDN.

### Privacy

* The camera is only used in the browser to read expressions; video never leaves the device.
* The microphone audio goes to the Aggie server for speech-to-text and is not stored there.
* Questions and answers are saved only in TarvyX (the student's AI Tutor history).
* Never commit `aggie/server/.env`. If a Groq, Hugging Face or Mongo key was ever shared or zipped, rotate it.
#   T M S _ E d u _ t e c h - 2 0 - 1 2 - 2 0 2 6  
 #   T M S _ E d u _ t e c h - 2 0 - 1 2 - 2 0 2 6  
 #   T M S _ E d u _ t e c h - 2 0 - 1 2 - 2 0 2 6  
 #   T M S _ E d u _ t e c h - 2 0 - 1 2 - 2 0 2 6  
 #   L M S  
 #   L M S  
 #   L M S  
 
# tarvyxedutech
