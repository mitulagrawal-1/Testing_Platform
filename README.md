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

## Run locally
```
# backend (needs Java 21 + Maven)
cd backend
export DB_URL=... DB_USERNAME=... DB_PASSWORD=...
mvn spring-boot:run

# frontend
cd frontend
npm install
npm run dev      # http://localhost:5173
```
