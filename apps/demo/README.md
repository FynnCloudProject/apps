# Demo App

Reference app for testing the FynnCloud App Bridge, isolated databases, webhooks, persistent storage, and UI hooks.

## Capabilities

- **App Bridge**: handshake (`fynncloud:ready` / `fynncloud:init`), toasts, host navigation, key-value storage, and theme sync.
- **REST API**: `/api/files` requests using scoped `AppAccessToken` bearer tokens.
- **Database**: auto-provisioned PostgreSQL schema and role.
- **Storage**: reads and writes under `/data`.
- **Webhooks**: `/api/events/webhook` with `X-FynnCloud-Signature` HMAC SHA-256 verification.
- **UI hooks**: sidebar entries (`ui.sidebar`) and file context menu actions (`hooks.file_actions`).

## Local development

```bash
npm install
npm run dev
```

## Docker

```bash
docker build -t ghcr.io/fynncloudproject/app-demo:1.0.0 .
docker run -p 8080:8080 \
  -e FYNNCLOUD_API_URL="http://host.docker.internal:8080" \
  ghcr.io/fynncloudproject/app-demo:1.0.0
```
