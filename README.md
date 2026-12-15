# Testing Portal – starter

React (Vercel) → Spring Boot (Render) → Postgres (Neon)

## 1. Neon (database)
1. Sign up at neon.com → create a project (pick a Singapore/Asia region).
2. Copy the connection details. Neon gives:
   `postgresql://USER:PASSWORD@ep-xxxx.aws.neon.tech/neondb?sslmode=require`
3. Convert it for Java (move user/password out, add `jdbc:`):
   - DB_URL = `jdbc:postgresql://ep-xxxx.aws.neon.tech/neondb?sslmode=require`
   - DB_USERNAME = `USER`
   - DB_PASSWORD = `PASSWORD`

## 2. Render (backend)
1. Push this repo to GitHub.
2. Render → New → **Web Service** → pick the repo.
3. Root Directory: `backend`, Language: **Docker**, Instance: **Free**.
4. Environment variables:
   - `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` (from Neon)
   - `AUTH_SECRET` = a long random string (32+ chars) that signs login tokens, e.g. `openssl rand -base64 48`
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD` (8+ chars), optional `ADMIN_NAME`: the first Testing Manager,
     created on startup only if no manager exists yet
   - `FRONTEND_URL` = your Vercel URL, e.g. `https://testing-portal.vercel.app`
     (comma-separate to also allow `http://localhost:5173`)
5. Deploy. Test: `https://<your-service>.onrender.com/api/health`

## 3. Vercel (frontend)
1. Vercel → Add New Project → same repo.
2. Root Directory: `frontend` (Vite is auto-detected).
3. Environment variable: `VITE_API_URL` = `https://<your-service>.onrender.com` (no trailing slash).
4. Deploy.

Note: after you add/change `FRONTEND_URL` on Render, it redeploys automatically.
If you change `VITE_API_URL` on Vercel, redeploy the frontend.

## Run locally (try changes before pushing)
Needs Docker Desktop and Node.js. No Java or Maven install needed.
```
# terminal 1: local Postgres + backend on http://localhost:8081
docker compose up --build

# terminal 2: frontend on http://localhost:5173 (talks to the local backend)
cd frontend
npm install
npm run dev
```
Open http://localhost:5173 and log in as the local Testing Manager: `manager@local.test` / `manager-dev-pass`
(set in `compose.yaml`; local only). Add a Tester from the dashboard to try the Tester view.
The local database is separate from Neon. Reset it with `docker compose down -v`.

After changing backend code, re-run `docker compose up --build`. Frontend changes reload instantly.

## Users and roles
Two global roles. See the workflow doc for the full permission table.
- **Test Manager**: creates projects, adds people to them, deletes cases/modules/runs, reopens runs,
  and acts as manager in every project. Manages accounts on the **People** page.
- **Tester**: works in the projects they're added to: modules, cases, tags, runs, assigning, executing.
  Can archive (not delete) cases, and close only runs they created.

A person can also be made manager of a single project from that project's Members tab.
There is no public sign-up: the first manager comes from `ADMIN_EMAIL` / `ADMIN_PASSWORD`,
then managers create every account. Passwords are bcrypt hashes; anyone can change their own under Account.

## How the workflow maps to the app
| Workflow | Where |
| --- | --- |
| Projects & members | Projects → New project; project → Members |
| Modules (up to 3 levels) | Project → Test cases → module tree on the left |
| Test cases, tags, versions | Project → Test cases → New case; module and type are optional. Open a case for its test results (every run) and edit history |
| Import cases from CSV | Project → Test cases → Import CSV (has a template); only Title is required |
| Bulk tag / priority / move / archive | Tick cases in the list → bar at the bottom |
| Build a run | Project → New test run: modules + tags (Any/All) + single cases, filters, live preview |
| Assign & split | Run → Assign: all to one, evenly, by module, by tag, or manually |
| Execute | Run → click a case. Keys: P/F/B/S/R pick a result, Enter saves & next, J/K move |
| Close / reopen, report | Run page header and Report tab |

Backend code: `backend/src/main/java/com/portal/backend/` (`domain/` entities, `api/` endpoints, `auth/` login).
Tables are created by Hibernate (`ddl-auto=update`) on startup.
