# ChatGPT Custom GPT → Calidad

Connect a [Custom GPT](https://chatgpt.com/gpts) to this IDE so ChatGPT can list, read, create, and update project files through Actions.

**No OpenAI API key.** You use your ChatGPT account on chatgpt.com. Calidad only needs `GPT_ACTIONS_SECRET` (a shared Bearer secret you invent) so Actions can call your server securely.

The IDE **ChatGPT** button opens chatgpt.com in a new browser tab.

## 1. Configure the server

In `apps/web/.env` (see `.env.example`):

```env
GPT_ACTIONS_SECRET="paste-a-long-random-secret"
# Optional: allow projectId "default" in Actions calls
GPT_ACTIONS_PROJECT_ID="your-project-cuid"
```

Restart `npm run dev` in `apps/web`.

The Actions API uses the same local actor as the IDE (`DEV_USER_*` when `AUTH_MODE=dev`). That user must already own or be a member of the project.

## 2. Expose HTTPS

ChatGPT’s servers cannot call `http://localhost`. Publish a public HTTPS origin, for example:

- [ngrok](https://ngrok.com/) — `ngrok http 3000`
- [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/)
- Or deploy `apps/web` behind HTTPS

Copy the HTTPS base URL (no trailing slash), e.g. `https://abc123.ngrok-free.app`.

## 3. Create the Custom GPT

1. Open ChatGPT → **Explore GPTs** → **Create** → **Configure**.
2. **Instructions** (suggested):

   > You are a coding assistant for a Calidad browser IDE project.
   > Prefer listFiles → readFile → propose a change → updateFile or createFile.
   > Never invent file IDs; always list files first.
   > Keep edits focused. When content is truncated, say so and ask before rewriting large files.

3. **Actions** → **Import from file** (or paste schema) using
   [`calidad-gpt-actions.yaml`](./calidad-gpt-actions.yaml).
4. Replace `https://YOUR_HOST` in the schema **servers** URL with your HTTPS origin.
5. **Authentication** → **API Key**:
   - Auth Type: **Bearer**
   - API Key: the same value as `GPT_ACTIONS_SECRET` (your secret — not an OpenAI platform key)

## 4. Smoke-test

In the GPT chat:

1. “List my Calidad projects.”
2. “List files in project \<id\>.”
3. “Read \<path\> and explain it.”
4. “Update that file to …”

You should see matching changes in the Calidad IDE (refresh or rely on live collab if connected).

## API surface

| Method | Path | operationId |
| --- | --- | --- |
| GET | `/api/gpt/projects` | `listProjects` |
| GET | `/api/gpt/projects/{projectId}/files` | `listFiles` |
| GET | `/api/gpt/projects/{projectId}/files/{fileId}` | `readFile` |
| POST | `/api/gpt/projects/{projectId}/files` | `createFile` |
| PATCH | `/api/gpt/projects/{projectId}/files/{fileId}` | `updateFile` |

File content in responses is capped (~60KB) with `truncated: true` when needed. Members, collab tokens, and workspaces are not exposed.
