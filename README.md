# Folio Notes

A full-stack note-taking application built with Vue, Express and SQLite.

[Source repository](https://github.com/DicksonChong1101/folio-notes)

## Project overview

Folio is a responsive notebook for writing, organizing and reading rich-text notes. On desktop, the library, note list and current note sit side by side. On a phone, opening a note gives the editor the full screen.

## Live demo

**URL** — Pending deployment. To try Folio locally, follow the installation instructions below.

## Core features

- Create a note with a title and body, then save it to SQLite.
- Browse saved notes and reopen them after a refresh.
- Edit a draft, preview the result and save it or cancel the changes.
- Review the note title in a confirmation dialog before permanently deleting it.
- Use a collapsible sidebar, a tablet drawer or a dedicated mobile reading view.

## Additional features

- Search titles, content and tags. Pin, sort, duplicate or filter notes.
- Format text with headings, bullets, emphasis, text colors and highlights. Adjust paragraph alignment and line spacing.
- Use the sticky toolbar, selection toolbar or context menus. Insert dividers and fixed local dates or times.
- Navigate by heading, switch to focus mode and choose a theme, typeface, text size or page width.
- Use Ctrl/Cmd+K for search, Ctrl/Cmd+S to save a draft and Ctrl/Cmd+Z to undo an edit.

## Technology stack

| Layer | Tools |
| --- | --- |
| Client | Vue 3, JavaScript, Vite, CSS and Lucide icons |
| Editor | ProseMirror with a custom document schema and history |
| API | Node.js 24, Express 5, Helmet and express-rate-limit |
| Storage | SQLite through Node's built-in `node:sqlite` module |
| Tests | Node's test runner and strict assertions |

## Project structure

| Path | Purpose |
| --- | --- |
| `src/App.vue`, `src/api.js` | Library, drafts, dialogs, preferences and HTTP requests |
| `src/NoteBody.vue`, `src/document.js` | Editor commands, selection, schema and text serialization |
| `src/` | Supporting components, formatting utilities and styles |
| `public/` | App icon and landscape cover |
| `server.js`, `server/app.js` | Startup, API routes, workspace checks, SQLite queries and static files |
| `server/content.js`, `server/seed.js`, `server/backup.js` | Shared content limits, sample notes and verified backups |
| `test/` | Editor and API tests |
| `Dockerfile`, `compose.yaml` | Container build and local volume configuration |

## System architecture

The Vue client sends JSON requests to the Express REST API. The API validates input and uses prepared SQLite statements scoped to the browser workspace. In production, Express also serves the compiled Vue application, keeping the client and API on the same origin.

```text
Vue client → Express REST API → SQLite
```

## Installation

Install Node.js 24.x with npm and Git. Once the repository has been populated, run the following commands. If using an extracted source archive, skip the first two commands and run the remaining commands in the directory containing `package.json`.

```sh
git clone https://github.com/DicksonChong1101/folio-notes.git
cd folio-notes
npm ci
npm run build
npm start
```

Open [Folio locally](http://127.0.0.1:3000). Express serves the compiled Vue app and API from the same origin. No separate database server or API key is required. Stop the process with Ctrl+C.

**Windows** — Alternatively, run `Start-Folio.cmd` to build the app and open [port 3188](http://127.0.0.1:3188). Use `npm.cmd` if PowerShell blocks the npm script.

**Development** — Stop the server and run `npm run dev`. Open the URL printed by Vite, usually [localhost:5173](http://localhost:5173). Vite forwards `/api` to Express on port 3000. Keep the same browser profile and hostname to retain access to a workspace.

## Database configuration

On startup, Folio creates the data directory, `folio.db`, the notes table and an index if missing. Each row stores a workspace ID, title, encoded body, tag, pin and cover flags, and timestamps. Rich-text metadata lives in the content string. SQLite uses write-ahead logging, so persist the whole directory.

| Variable | Default outside Docker | Purpose |
| --- | --- | --- |
| `DATA_DIR` | `./data` | Writable SQLite directory |
| `HOST` | `127.0.0.1` | Listen address |
| `PORT` | `3000` | HTTP port |
| `SEED` | Enabled | Set to `0` to skip the seven starter notes for new workspaces |
| `NODE_ENV` | Unset | Set to `production` for HTTPS deployments with secure cookies |
| `TRUST_PROXY` | Off | Set to `1` only when the app sits behind one trusted proxy hop |

Use `npm run backup` with the same `DATA_DIR` as the server. It creates and checks a SQLite snapshot in `backups/` under that directory. The backup includes every workspace and must stay private. Browser cookies are stored separately.

### Docker and Railway

For local Docker use, run `docker compose up --build`. Compose maps port 3000 to localhost and mounts the named volume `notes` at `/data`.

For a future Railway deployment, use the root Dockerfile and one service instance. The build stage installs locked dependencies and builds Vue. The runtime starts `node server.js` as the `node` user.

1. Set `HOST=0.0.0.0`, `NODE_ENV=production` and `DATA_DIR=/data`. Use the port supplied by Railway.
2. Mount a new [persistent volume](https://docs.railway.com/volumes) at `/data`. Verify that the runtime user can write to the mounted directory. Leave local databases out of the image.
3. Configure an HTTP [health check](https://docs.railway.com/deployments/healthchecks) at `/health`. It reports server availability. Verify storage separately.
4. Before sharing the HTTPS URL, save a disposable note, restart the service and reopen the note in the same browser. Check isolation in a second browser profile.

## RESTful API

Begin with `GET /api/notes`. Keep the returned HttpOnly `folio` cookie for subsequent requests. All note queries use the workspace associated with that cookie. Send JSON for writes.

| Method | Path | Successful response |
| --- | --- | --- |
| GET | `/api/notes` | 200, array ordered by pin status and recent updates |
| GET | `/api/notes/:id` | 200, one note |
| POST | `/api/notes` | 201, created note |
| PUT | `/api/notes/:id` | 200, replaced note |
| DELETE | `/api/notes/:id` | 204, empty body |
| GET | `/health` | 200, `{"ok":true}` |

Example POST or PUT body

```json
{
  "title": "Weekend plans",
  "content": "## Saturday\n- Visit the bookshop",
  "tag": "Personal",
  "pinned": 0,
  "cover": 1
}
```

Responses include a numeric `id` and Unix millisecond timestamps `created` and `updated`. PUT replaces the editable fields. Omitted optional fields reset to an empty tag and zero flags. Preserve the encoded `content` when changing only metadata.

- Title and content are required. The title limit is 120 UTF-16 code units. Content allows 20,000 units after removing formatting metadata and 600,000 encoded units.
- A tag allows up to 24 letters, numbers, spaces, underscores or hyphens. Flags accept the numbers `0` and `1`.
- JSON errors contain an `error` message. Status codes include 400 for invalid input, 401 for a missing workspace, 403 for cross-site requests, 404 for missing or inaccessible notes, 409 for a full workspace, 413 for oversized requests and 429 for rate limiting.

## Testing

Run `npm test` after installation. Editor tests cover serialization, legacy highlights, keyboard commands, paragraph inheritance, colors, clipboard handling and toolbar placement. API tests use temporary databases and loopback HTTP servers on dynamically assigned ports. They cover CRUD, validation, workspace isolation and persistence across restarts.

Run `npm run build` to check the production bundle. For a browser smoke test, start the server with an empty temporary `DATA_DIR` and use a separate browser profile. Save a formatted note, reload it, edit it and search for the new text. Cancel deletion once, then confirm it and reload. Repeat on a narrow viewport and check the console and HTTP responses.

## Design decisions

- A three-panel desktop layout keeps navigation, note selection and reading accessible; smaller screens use a drawer and dedicated note view.
- Explicit save and cancel actions separate draft editing from persisted content.
- SQLite avoids a separate database service for this single-instance demo.
- Anonymous cookie-based workspaces separate browser sessions without requiring account registration. This is not a full authentication system.

## AI usage documentation

The following examples use excerpts from the original development prompts, with English translations. The code generation and checks described here were performed with the coding assistant.

### Bullet list behavior

**Original prompt** — “Enter 自动继承下一个 Bullet Point。连续 Enter 在空白项目退出列表。” (Continue the list on Enter and exit it when Enter is pressed on an empty item.)

**AI-generated output** — ProseMirror input rules and an Enter handler for bullet blocks in `src/document.js`.

**Modifications / verification** — The handler preserves paragraph attributes when splitting a populated item and converts a blank item to body text. Tests in `test/format.test.js` exercise `-`, `*` and `•` followed by a space, then check continuation and exit.

**Reasoning** — Using the existing block representation keeps saved lists compatible with earlier notes.

### Sticky editing controls

**Original prompt** — “展开和收起状态均支持 Sticky Position。” (Keep both toolbar states sticky.)

**AI-generated output** — A shared toolbar container with Preview and Write in the same left-hand position.

**Modifications / verification** — The assistant removed the old last-button alignment rule and adjusted spacing to keep Redo on the first row at 1280 px. In a 60-paragraph test note, ten clicks at the same position kept the scroll offset at 1,440 px. The bottom of the note was also checked at a 390 px viewport.

**Reasoning** — Keeping the container and its layout stable prevents a mode change from moving the text or requiring a scroll back to the top.

## Known limitations

- A 90-day browser cookie identifies an anonymous demo workspace. Clearing it or switching profiles can leave notes inaccessible. There is no account recovery or cross-device sync. Avoid sensitive data.
- Changes require an explicit save. Concurrent edits use the last successful write.
- Each workspace holds up to 200 notes. API traffic is limited to 120 requests per minute per IP. Old workspaces are retained until removed by the operator.
- Clipboard access depends on browser permissions. Use keyboard paste if access is denied.
- The deployment instructions describe a single-instance setup. A hosted Railway deployment and physical mobile devices have not been tested.


## Author

Dickson Chong — [GitHub](https://github.com/DicksonChong1101).
