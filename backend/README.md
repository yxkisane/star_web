# Backend

Modular Flask backend with WebSocket chat hub.

## Quick Start

1. Create virtual env & install deps (ensure `flask` and `flask-sock`).
2. Copy `.env.example` to `.env` (or export vars) and adjust.
3. Run: `python -m backend.run` (honors APP_HOST / APP_PORT).

## Environment Variables

| Name | Description | Default / Derivation |
|------|-------------|----------------------|
| APP_HOST | Bind host | 0.0.0.0 |
| APP_PORT | Bind port | 5000 |
| APP_DEBUG | Flask debug flag | true |
| FRONTEND_ORIGIN | Single frontend origin (auto seeds ALLOWED_ORIGINS if not set) | http://localhost:3000 |
| ALLOWED_ORIGINS | CORS origins list (overrides auto) | Derived from FRONTEND_ORIGIN + variants |
| BACKEND_ORIGIN | (Optional) External backend base URL for clients | - |
| APP_DB_PATH | Main SQLite DB path | backend/app.db |
| WORK_DB_PATH | Work records DB path | backend/work_records.db |
| OSS_ACCESS_KEY_ID | OSS key id (optional) | - |
| OSS_ACCESS_KEY_SECRET | OSS secret (optional) | - |
| OSS_REGION | OSS region (optional) | - |
| OSS_BUCKET | OSS bucket (optional) | - |

## WebSocket Endpoint

`/ws/chat` implements frames:

- Client auth first: `{ "auth": { "uid": "user_uid" } }` -> server replies `{"type":"ready"}`.
- Actions (request/response via `id` echo): `friend_list`, `group_list`, `group_detail`, `pm_history`, `gm_history`, `pm_send`, `gm_send`.
- Push events: `{ "type":"pm_message", "message": {...} }`, `{ "type":"group_message", ... }`.
- Ping: send `{ "type":"ping" }` receive `{ "type":"pong" }`.

Messages may include `client_id` for optimistic de-dup on client.

## HTTP Routes (subset)

- `POST /login`
- `GET /chat/friends`
- `GET|POST /chat/groups`
- `GET|POST /chat/private/<peer_uid>/messages` (supports `since_id`, `limit`)
- `GET /records` / `POST /records`
- `GET|POST /chat/groups/<group_id>/invites`

## Response Format

Uniform JSON:

Success: `{ "ok": true, ... }`
Error: `{ "ok": false, "error": "message" }`

## Two-URL Configuration Pattern

You only need to define:

1. `FRONTEND_ORIGIN` (e.g. http://app.example.com)
2. `BACKEND_ORIGIN` (e.g. https://api.example.com)

If `ALLOWED_ORIGINS` is not explicitly set, it is auto-derived from `FRONTEND_ORIGIN` (adding localhost/127.0.0.1 or https variant for dev convenience). Frontend builds should expose `NEXT_PUBLIC_BACKEND_URL` (or `BACKEND_ORIGIN`) so `lib/config.ts` resolves all API calls and the WebSocket client.

## Notes

- In-memory WebSocket hub (dev) not suitable for multi-process without external pub/sub.
- Add DB schema migration script if running clean environment.
