# TarvyX Teaching Studio

The teacher's modern dashboard, inside the Teacher Portal at **`/teacher/studio`**
(e.g. `https://teacher.tarvyxedutech.tarvyxmindsystems.com/teacher/studio`).

Teachers open it from the Teacher Portal sidebar → **Teaching Studio**. It uses the
portal's own sign-in, so there is no extra login, and it reads and writes the same
database as the rest of the app.

## What teachers can do

| Page | What it does |
|---|---|
| Overview | Today's classes (with **Join** for online classes), live attendance status, class trends (8 weeks), work waiting for review, homework due soon, students needing attention, announcements |
| Classes / Class page | Every class with attendance, homework hand-in rate and test average; roster with parent phone (tap to call), CSV export, class whiteboard |
| Students | Search, filter by class and "needs attention / top", sort, CSV export |
| Homework & projects | Set homework (with due date) or a project for a whole class: every student is notified. See who has handed in, read answers, open attachments. **Review projects with 1–5 stars and feedback**: the student and parent see it |
| Attendance | The day's timetable classes; everyone starts present; mark late/absent, add remarks, or mark the class cancelled. **Submit = locked**: only an Admin can change it (same rule as the classic portal) |
| Timetable | The teacher's week, today highlighted, the current class outlined |
| TarvyxBoard | Lesson whiteboards (Excalidraw, free for commercial use, MIT licence). **Saved to the teacher's account**: open the same board on a laptop, tablet or phone. Works offline for a while: changes are kept on the device and sent when the internet returns. Export PNG, Present full screen |
| Settings | Phone number, theme, links to password/email change |

Works on phones (bottom tab bar, tables become cards), tablets and laptops, in light and dark mode.

## How it fits into the app

```
studio/web/            this React source (Vite)
studio/shell.html      built page shell: served by FastAPI only to signed-in teachers
public/teacher/studio/ built JavaScript, CSS and whiteboard fonts: served by Vercel's CDN
teacher_studio.py      the JSON API (/teacher/api/studio/...) + the /teacher/studio page
```

The built files are committed, so **Vercel does not need to build anything**: push and it deploys.

## Changing the Studio

You need [Node.js](https://nodejs.org) 18+.

```bash
cd studio/web
npm install          # first time only
npm run build        # rebuilds public/teacher/studio and studio/shell.html
```

Then commit and push as usual. To work on it with live reload, start the app on your PC
(`python server.py`, port 8000), then in another terminal `npm run dev` and open
http://localhost:5173/teacher/studio/ (sign in on http://localhost:8000/teacher/login first).

Rules that keep it tidy:

* Pages never fetch data themselves: everything goes through `src/services/api.js`.
* Every API endpoint checks the teacher's sign-in and only touches that teacher's own classes.
* Attendance uses the portal's own `save_session` (submit = lock), so both screens always agree.
