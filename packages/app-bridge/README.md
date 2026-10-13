# @fynncloud/app-bridge

Browser SDK for [FynnCloud](https://fynncloud.ch) apps.

FynnCloud renders app UIs inside a sandboxed `<iframe>`. `@fynncloud/app-bridge` handles `window.postMessage` RPC between your app frontend and the FynnCloud host window. It runs only in the browser; app backends talk to FynnCloud over HTTP (reverse proxy headers, webhooks, and REST APIs).

## Installation

With a bundler (Vite, SvelteKit, React, Vue, etc.):

```bash
npm install @fynncloud/app-bridge
```

```ts
import { fynncloud } from '@fynncloud/app-bridge';

fynncloud.init();
```

TypeScript declarations are included.

Without a bundler (plain HTML / server-rendered templates):

```html
<script src="https://cdn.jsdelivr.net/npm/@fynncloud/app-bridge@0.1/dist/app-bridge.global.js"></script>
<script>
  window.fynncloud.init();
</script>
```

Pin the version matching your target FynnCloud release, or bundle `dist/app-bridge.global.js` in your app's static assets if you don't want an external CDN dependency.

## Compatibility

Declare the supported FynnCloud Server version range in `manifest.json`:

```json
"compatibility": {
  "fynncloud": ">=1.0.0 <2.0.0"
}
```

The server checks `compatibility.fynncloud` before installing or launching the app.

## Quick Start

```ts
import { fynncloud } from '@fynncloud/app-bridge';

fynncloud.init();

console.log(fynncloud.context.appId);
console.log(fynncloud.context.theme);        // 'dark' | 'light'
console.log(fynncloud.context.primaryColor); // e.g. '#6366f1'
console.log(fynncloud.context.locale);       // e.g. 'en', 'de'
console.log(fynncloud.context.version);      // e.g. '1.0.0'

if (fynncloud.context.user) {
  console.log(fynncloud.context.user.id, fynncloud.context.user.email);
}

fynncloud.on('themeChange', ({ theme }) => {
  console.log('Theme:', theme);
});

fynncloud.on('tokenRefresh', (newToken) => {
  console.log('New token:', newToken);
});

fynncloud.on('tokenError', ({ reason }) => {
  console.warn('Token error:', reason);
});

await fynncloud.showToast('Saved', 'success');
```

## Guides

### Theme Synchronization

The bridge keeps the `dark` and `light` classes on `document.documentElement` in sync with the host theme, so Tailwind (`darkMode: 'class'`) and `:root.dark` / `:root.light` CSS rules work without extra setup:

```css
:root.dark {
  background-color: #0f172a;
  color: #f8fafc;
}
:root.light {
  background-color: #ffffff;
  color: #0f172a;
}
```

Listen to `themeChange` if you also track theme in a store:

```ts
fynncloud.on('themeChange', ({ theme }) => {
  myThemeStore.setTheme(theme);
});
```

### Sidebar & Route Synchronization

When `manifest.json` defines `ui.sidebar`:

```json
{
  "ui": {
    "launcher": true,
    "entrypoint": "/",
    "sidebar": [
      {
        "id": "dashboard",
        "label": "Dashboard",
        "icon": "heroicons:squares-2x2-solid",
        "position": "top_nav",
        "target": "/"
      },
      {
        "id": "settings",
        "label": "Settings",
        "icon": "heroicons:cog-6-tooth-solid",
        "position": "bottom_nav",
        "target": "/settings"
      }
    ]
  }
}
```

Clicking a sidebar item updates the iframe route, and internal `popstate` navigations notify the host so the active sidebar item updates without reloading the iframe.

### Authentication & Sandboxed Requests

Your iframe runs with an opaque origin (no `allow-same-origin`), so the browser does not send session cookies and `localStorage` / `document.cookie` are unavailable (use `fynncloud.storage` instead).

Call your own app backend via `fynncloud.fetch`, which resolves relative paths against your app's proxy prefix and attaches the scoped `AppAccessToken`:

```ts
const res = await fynncloud.fetch('/api/status');
```

Static assets (`GET` outside `/api/**`) are served without credentials. For `/api/**`, the gateway verifies the `AppAccessToken` and forwards `Authorization: Bearer <AppAccessToken>`, `X-Forwarded-Prefix`, and `X-FynnCloud-User-ID` while stripping any client-supplied `X-FynnCloud-*` headers.

For direct calls to FynnCloud's REST API, request the needed scopes in `manifest.json` (`"permissions": ["files:all:read"]`) and pass `fynncloud.context.token` as a Bearer token:

```ts
const token = fynncloud.context.token;
if (!token) throw new Error('Not authenticated');

const res = await fetch('/api/files', {
  headers: { Authorization: `Bearer ${token}` }
});
```

Scoped tokens expire after 15 minutes. The host refreshes them in the background, updates `fynncloud.context.token`, and emits `tokenRefresh` (or `tokenError` if the host session ends).

### File Actions

Apps can register file context menu entries under `hooks.file_actions`:

```json
"hooks": {
  "file_actions": [
    {
      "id": "edit-markdown",
      "label": "Edit Markdown",
      "extensions": [".md", ".markdown"],
      "icon": "heroicons:pencil-square-solid",
      "mode": "navigate",
      "target": "/editor"
    }
  ]
}
```

Read the selected file on initial launch or while already open:

```ts
if (fynncloud.context.fileId) {
  loadFile(fynncloud.context.fileId, fynncloud.context.fileName);
}

fynncloud.on('fileAction', (payload) => {
  loadFile(payload.fileId, payload.fileName);
});
```

### Host-Relayed Real-Time Events

Instead of holding an SSE/WebSocket connection per open tab, backends can publish events through the host's shared browser stream:

1. Declare `"realtime:push"` in `permissions`.
2. Publish from your backend (up to 100 events per request, 5,000 recipients per event, 256 KB per event):

```http
POST {FYNNCLOUD_API_URL}/api/apps/realtime/publish
X-FynnCloud-App-ID: my-app
X-FynnCloud-App-Secret: <secret>
Content-Type: application/json

{ "events": [ { "userIds": ["<uuid>"], "event": "message.created", "data": { "id": "..." } } ] }
```

3. Subscribe in the iframe:

```ts
if (fynncloud.context.hostRealtime) {
  fynncloud.onRealtime((event, data) => applyEvent(event, data));
  fynncloud.onRealtimeReady(() => resyncFromBackend());
}
```

Delivery is best-effort; events sent during a host stream reconnect are not replayed, so resync inside `onRealtimeReady`. Check `GET /api/apps/capabilities` (`realtime: true`) and `context.hostRealtime` if you need a fallback stream on older hosts.

## RPC Reference

All methods return a `Promise`.

### `showToast(message, type?, duration?)`

```ts
await fynncloud.showToast('Changes saved', 'success', 3000);
// type: 'info' | 'success' | 'warning' | 'error' (default 'info')
// duration: ms (default 3000)
```

### `navigate(path, external?)`

```ts
await fynncloud.navigate('/files');
await fynncloud.navigate('https://docs.fynncloud.ch', true);
```

### `close()`

```ts
await fynncloud.close();
```

### `ping()`

Returns `{ pong: true, timestamp, version }`:

```ts
const { version } = await fynncloud.ping();
```

### `storage`

Per-app, per-user key-value storage persisted by the host:

```ts
await fynncloud.storage.set('prefs', { viewMode: 'grid', zoom: 1.2 });
const prefs = await fynncloud.storage.get('prefs');
await fynncloud.storage.delete('prefs');
```

## License

MIT © [FynnCloud](https://fynncloud.ch)
