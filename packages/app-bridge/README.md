# @fynncloud/app-bridge

Browser SDK for [FynnCloud](https://fynncloud.ch) apps.

FynnCloud renders app UIs inside a sandboxed `<iframe>` next to the left App Switcher rail (`AppRail`). `@fynncloud/app-bridge` handles `window.postMessage` RPC between your app frontend and the FynnCloud host window. It runs only in the browser; app backends talk to FynnCloud over HTTP (gateway identity headers, webhooks, and REST APIs).

For the full developer guide, see [https://docs.fynncloud.ch/developer/apps/app-bridge/](https://docs.fynncloud.ch/developer/apps/app-bridge/).

## Installation

With a bundler (Vite, SvelteKit, React, Vue, etc.):

```bash
npm install @fynncloud/app-bridge
```

```ts
import { fynncloud } from '@fynncloud/app-bridge';

fynncloud.on('init', (ctx) => {
  console.log(ctx.appId, ctx.theme, ctx.locale, ctx.user?.username);
});

fynncloud.init();
```

Without a bundler (plain HTML / server-rendered templates):

```html
<script src="https://cdn.jsdelivr.net/npm/@fynncloud/app-bridge@1/dist/app-bridge.global.js"></script>
<script>
  window.fynncloud.init();
</script>
```

## Quick Start

```ts
import { fynncloud } from '@fynncloud/app-bridge';

fynncloud.on('init', (ctx) => {
  console.log('App:', ctx.appId, 'Theme:', ctx.theme, 'Host:', ctx.version);
  // Note: ctx.user contains { id, username?, displayName?, status?, ... } (never email or role).
  // Without the `user:read` permission, ctx.user contains only `{ id }`.
});

fynncloud.on('themeChange', ({ theme }) => {
  console.log('Theme:', theme);
});

fynncloud.on('tokenRefresh', (newToken) => {
  console.log('Token refreshed');
});

fynncloud.init();

// Call your own container backend (automatically prefixed with /api/apps/<id>/proxy + Bearer token)
const res = await fynncloud.fetch('/api/status');
await fynncloud.showToast('Ready', 'success');
```

## Authentication & Sandboxed Requests

Your iframe runs with an opaque (`null`) origin (no `allow-same-origin`), so the browser never sends session cookies and `window.localStorage` / `document.cookie` are blocked.

- **Your own backend (`/api/**`):** Use `fynncloud.fetch('/api/items')`. It automatically prefixes `/api/apps/<appId>/proxy`, injects `Authorization: Bearer <AppAccessToken>`, and retries once on `401` after refreshing the token.
- **FynnCloud Core REST API:** Pass an absolute URL using `fynncloud.context.apiBase` (e.g. ``fynncloud.fetch(`${fynncloud.context.apiBase}/api/files/all`)``). Paths starting with `/api/apps/`, `/api/presence`, or `/api/user/status` resolve against `context.apiBase` automatically.
- **Cross-app calls:** Declare the target in `manifest.json` under `integrations`, check `fynncloud.getIntegration('calendar')?.available`, and call `fynncloud.fetchApp('calendar', '/api/events')`.
- **Per-browser preferences:** Use `fynncloud.storage.get/set/delete` (backed by host `localStorage`, max 64 KB per value, 50 keys per app).

## Host-Relayed Real-Time Events

Instead of holding an SSE/WebSocket connection per open tab, backends with `realtime:push` can publish events through `POST ${FYNNCLOUD_API_URL}/api/apps/realtime/publish` and receive them in the iframe:

```ts
if (fynncloud.context.hostRealtime) {
  fynncloud.onRealtime((event, data) => applyEvent(event, data));
  fynncloud.onRealtimeReady(() => resyncFromBackend());
}
```

## License

MIT © [FynnCloud](https://fynncloud.ch)
