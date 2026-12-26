# Neko Flow Social Service

This small service provides the online layer for friend status and lightweight companion interactions.

It includes anonymous device accounts, presence heartbeats, friend requests, friend status, four interaction types, and an SSE event stream. Focus sessions and activity history remain local to each device.

## Run locally

Node.js 22.5 or later is required because the service uses the built-in `node:sqlite` module.

```bash
PORT=8787 DB_PATH=./.data/social.sqlite3 node server/index.mjs
```

## Deploy on a VPS

Copy `deploy/social/.env.example` to `deploy/social/.env`, set `SOCIAL_DOMAIN` and `CORS_ORIGIN`, then run:

```bash
docker compose -f deploy/social/docker-compose.yml up -d --build
```

Caddy provisions HTTPS for the configured domain. Keep the SQLite volume and the Caddy data volume backed up.

## API surface

- `POST /v1/auth/anonymous`
- `GET /v1/me`
- `POST /v1/presence`
- `GET /v1/users/search?q=...`
- `GET /v1/friends`
- `GET /v1/friends/requests`
- `POST /v1/friends/requests`
- `POST /v1/friends/requests/:id`
- `GET /v1/interactions`
- `POST /v1/interactions`
- `GET /v1/events`

The current account model is anonymous and device-based. Email, password, account recovery, moderation, and push notifications are planned before a public production launch.
