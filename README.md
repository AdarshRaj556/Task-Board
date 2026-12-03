# TaskBoard

A small Jira-style project tracker. Projects have boards, boards have columns, columns hold issues.
Issues can be dragged between columns, assigned, commented on, and every change is logged.

**Live demo:** https://task-board-47fn.vercel.app
(log in with `admin@demo.com` / `Demo@1234`; the API is on a free plan, so the first request can take about 30 seconds)

**Stack:** React + TypeScript + Vite, Node + Express + TypeScript, Prisma, PostgreSQL.

**Hosting:** frontend on Vercel, API on Render, database on Neon. Vercel forwards `/api/*` to the API, so the browser only talks to one domain and the login cookies work.

## Run it

You need Node 18+ and Docker (for the database).

```bash
# 1. database
docker compose up -d            # postgres on localhost:5434 (needs Docker running)

# 2. backend
cd backend
cp .env.example .env            # then adjust the keys
npm install
npx prisma migrate deploy
npm run seed                    # optional demo data
npm run dev                     # http://localhost:8080

# 3. frontend (new terminal)
cd frontend
npm install
npm run dev                     # http://localhost:5173
```

Demo logins after seeding (password `Demo@1234`): `admin@demo.com`, `dev@demo.com`, `viewer@demo.com`.

## Tests and load check

```bash
cd backend
docker compose exec db psql -U postgres -c "create database taskboard_test"   # once
npm test          # 84 api tests against taskboard_test
npm run coverage  # same tests plus a coverage summary
npm run load      # request rate / latency (run the seed first)

cd ../frontend
npm test          # 56 UI tests (jsdom, mocked api)
```

## Browser test

`e2e/` has a Playwright script that signs up new users and clicks through the main flows in a visible browser.
It runs against the live site by default.

```bash
cd e2e
npm install
npx playwright install chromium
npm test                                  # or BASE_URL=http://localhost:5173 npm test
```

## Who can do what

| Role | Where | Can do |
|---|---|---|
| ADMIN | whole app | create projects (becomes the project owner) |
| Owner (`GLOBAL_ADMIN`) | project | everything in the project |
| Admin (`PROJECT_ADMIN`) | project | boards, columns, members |
| Member (`MEMBER`) | project | issues and comments |
| Viewer (`PROJECT_VIEWER`) | project | read only |

Only an ADMIN can make someone a project admin. New accounts are always plain users; use the seed
script or the database to make the first ADMIN.

## Folder layout

```
backend/
  prisma/            schema + migrations
  src/routes/        url -> handler
  src/middlewares/   login check, role checks, "does this id belong to this project"
  src/services/      issue / board / comment logic
  tests/             api tests (vitest + supertest)
  scripts/load.ts    load test (autocannon)
frontend/src/
  api/               fetch wrappers, one file per area
  pages/             Login, Signup, Projects, ProjectPage, BoardPage, IssueModal, EditProfile
  components/        Navbar
```

## API

| Area | Endpoints |
|---|---|
| Auth | `POST /signup /login /refresh /logout` |
| Profile | `GET /profile`, `PATCH /profile/edit`, `PATCH /profile/password`, `POST /profile/avatar`, `GET /profile/projects` |
| Admin | `POST /admin/createProject`, `POST /admin/project/addMember/:projectId/:role`, `PATCH /admin/assignRole/:projectId/:userId/:role` |
| Project | `GET /project/allMember/:projectId`, `PATCH /project/update/:projectId` |
| Boards | `GET /project/board/boards/:projectId`, `GET /project/board/:projectId/:boardId`, `POST /project/board/createBoard/:projectId`, column add / rename / delete under `/project/board/column/...` |
| Issues | under `/project/board/issue/...`: add, move (`changeColumn`), assign, edit, delete, activity |
| Comments | under `/project/board/comment/:projectId/:boardId/:issueId/...` |
| Notifications | `GET /notifications`, `/notifications/unread-count`, `PATCH /notifications/read-all`, `PATCH /notifications/:id/read` |
