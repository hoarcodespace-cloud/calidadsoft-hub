# Calidad

Browser IDE for coding projects: a file tree, Monaco editor, tabs, PostgreSQL persistence, and live editing across windows. Later phases add sign-in and an isolated runner.

The Next.js app is `apps/web`. Shared path and role rules are `packages/shared`.

## Architecture

```text
Browser (Next.js)
  IDE layout, Monaco, file tree, tabs, autosave
        |
        | HTTPS JSON, same origin
        v
Next.js server
  project and file APIs
  role checks (owner, editor, viewer)
  path validation
        |
        v
PostgreSQL
  users, projects, files, members, executions

Live editing
  apps/collaboration-server
  WebSocket + Yjs
  flushes canonical file text back to PostgreSQL

Phase 4, not running yet
  apps/runner
  separate process
  one locked-down container per run
```

The Next.js process never evaluates project source. `POST /api/projects/:id/executions` checks permission and returns 503 until a runner URL is implemented outside this process.

Prisma talks to PostgreSQL through the `pg` driver (`@prisma/adapter-pg`). Schema changes live in `apps/web/prisma/migrations`.

Phase 1 uses `AUTH_MODE=dev`: one local user from `DEV_USER_EMAIL` owns projects created here. Production mode refuses that shortcut. Phase 2 replaces `getActor()` with a session from Auth.js (or Clerk or Supabase Auth) without changing the membership checks.

## Repository

```text
apps/web                   Next.js IDE, Prisma schema, API routes
apps/collaboration-server  WebSocket rooms, one Yjs document per file
packages/shared            path rules, roles, file tree, language helpers, collab tokens
```

Planned, not created until that phase starts:

```text
apps/runner
```

## Database

PostgreSQL tables:

- `User` — id, name, email, avatar, createdAt
- `Project` — id, name, ownerId, language, entryPath, createdAt, updatedAt
- `ProjectFile` — id, projectId, path, name, content, type (`FILE` or `FOLDER`), optional `documentState` Yjs snapshot, updatedAt
- `ProjectMember` — id, projectId, userId, role (`OWNER`, `EDITOR`, `VIEWER`)
- `Execution` — id, projectId, userId, status, startedAt, finishedAt

File text in `ProjectFile.content` is the canonical copy. Refreshing the browser reloads it from PostgreSQL. While the collaboration socket is connected, the collaboration server writes that column and the binary Yjs snapshot in `documentState`. If the socket is down, the editor falls back to autosave.

## API

| Method | Path | Who |
| --- | --- | --- |
| GET, POST | `/api/projects` | signed-in actor |
| GET | `/api/projects/:projectId` | viewer or above |
| PATCH, DELETE | `/api/projects/:projectId` | owner |
| GET, POST | `/api/projects/:projectId/files` | read / editor |
| PATCH, DELETE | `/api/projects/:projectId/files/:fileId` | editor |
| GET, POST | `/api/projects/:projectId/members` | viewer / owner |
| PATCH, DELETE | `/api/projects/:projectId/members/:memberId` | owner |
| POST | `/api/projects/:projectId/executions` | editor; refuses to run code |
| GET | `/api/projects/:projectId/collab` | viewer; returns a WebSocket URL and a short-lived token |
| GET | `/api/gpt/projects` | ChatGPT Actions Bearer (`GPT_ACTIONS_SECRET`) |
| GET, POST | `/api/gpt/projects/:projectId/files` | ChatGPT Actions; list / create |
| GET, PATCH | `/api/gpt/projects/:projectId/files/:fileId` | ChatGPT Actions; read / update |

Paths are normalized, reject `..`, absolute paths, slashes inside a name, and null bytes. A folder cannot be moved into itself. Names are unique per parent because the full path is unique per project.

Roles:

- Owner edits, runs, renames the project, and manages members.
- Editor edits and runs.
- Viewer can open files and output only.

## ChatGPT

The IDE **ChatGPT** button toggles a right-side panel where you can paste replies from ChatGPT (no API key). Use **Open ChatGPT** in that panel to work in a browser tab, then paste the result back.

## Collaboration

1. The browser opens `/project/:projectId` and loads canonical files from PostgreSQL.
2. It asks `GET /api/projects/:projectId/collab` for a WebSocket URL and a signed token.
3. The collaboration server checks that token before accepting the socket. Viewers receive updates and do not publish edits.
4. Each open file is a Yjs text document named `projectId/fileId`. Monaco binds to it through `y-monaco` after the first sync, including remote cursors.
5. The people panel lists the windows currently in that file.
6. The client reconnects with the same document id. Yjs merges concurrent edits.
7. On a timer, and when the last client disconnects, the server writes the current text to `ProjectFile.content` and the snapshot to `documentState`.

Start the collaboration server in a second terminal with `npm run dev:collab` from the repository root. The IDE header shows **Live** when the open file is connected. Two windows of the same project share keystrokes. If that server is not running, the header stays on **Connecting** and autosave keeps writing the file.

The browser editor is the native provider. Other editors are listed in **Connect editor** and only advertise capabilities they can actually perform. CodeSandbox and StackBlitz stay external-only because they do not offer an official live document API. CodeShare has no document API either. The extension in `apps/codeshare-extension` reads a CodeShare tab that is already open and publishes that buffer into one project file. VS Code is designed to join the same rooms later. GitHub can represent import and export, not live sync.

## CodeShare extension

The extension is two-way. CodeShare and the chosen Calidad file stay in sync while both tabs are open.

```powershell
npm run build:extension
```

In Chrome, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, and select `apps/codeshare-extension`. Restart the collaboration server once so it accepts the extension origin. Open the Calidad project, open the CodeShare tab, and type in either place. The project entry file and that CodeShare buffer stay in sync. The extension badge shows **ON** while the link is live. Use the popup only when a different file should receive the buffer.

Rooms on the server are `projectId/fileId` so a rename does not split the document. `project:{projectId}:file/{path}` is the logical name used by the provider package. The file tree uses `projectId/tree`.

Environment variables in `apps/web/.env`:

- `DATABASE_URL`
- `COLLAB_SECRET`
- `COLLAB_PUBLIC_URL` (default `ws://127.0.0.1:4001`)
- `COLLAB_PORT` (default `4001`)

## Runner security model (phase 4)

User code is untrusted.

- The runner is a different service. This Next.js process does not spawn it in-process and does not call `eval`.
- Each run copies the project files into a fresh temporary directory inside a container.
- The container is non-root, has no host mounts, has a read-only root filesystem except the work directory, and drops extra capabilities.
- CPU, memory, process count, disk, and wall-clock time are limited. The container is removed when the run finishes or is stopped.
- The container environment does not receive `DATABASE_URL` or other application secrets.
- Output is streamed back on a WebSocket and shown in the Output panel. A preview URL, if a project serves HTTP, is a proxy on a temporary hostname, not a published container port.
- Executions are rate-limited per user. The `Execution` row records status only after a real run is accepted.

## Local setup

Requirements: Node.js 20+, Docker with the daemon running.

```powershell
cd apps/web
copy .env.example .env
npm install
docker compose up -d
npx prisma migrate dev
npx prisma db seed
npm run dev
```

From the repository root, `npm run dev` starts the IDE and `npm run dev:collab` starts live editing. Open http://localhost:3000. `COLLAB_SECRET` in `apps/web/.env` must match on both processes; the collaboration server reads that file.

Shared path tests:

```powershell
npm test
```

## Phase 1 behavior

- Create, rename, and delete projects.
- Create, rename, delete, and move files and folders.
- Open several files in tabs.
- Monaco syntax highlighting, line numbers, autocomplete for the languages Monaco supports, and editor settings (font size, tab size, word wrap, minimap).
- Autosave about half a second after typing, and on Ctrl+S, when live editing is disconnected.
- Live editing when `npm run dev:collab` is running: two windows of the same file share text and cursors.
- Share dialog copies `/project/[projectId]`, lists members, and can invite an existing account as editor or viewer.
- Run and Stop are visible. Run does not execute project code. It records that the isolated runner is not configured.
