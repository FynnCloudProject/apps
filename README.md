# FynnCloud App Store Registry

Catalog and registry for [FynnCloud](https://fynncloud.ch) apps. Merging to `main` pins unpinned image digests, builds the catalog and storefront, and publishes to [apps.fynncloud.ch](https://apps.fynncloud.ch/index.json).

## Structure

```text
apps/
├── schemas/app-manifest-v1.json   # Manifest JSON Schema
├── template/                      # Starter files for new apps
├── apps/<id>/                     # App manifests, icons, READMEs, and media
├── packages/app-bridge/           # @fynncloud/app-bridge frontend SDK
├── storefront/                    # Public catalog UI
└── scripts/
    ├── build-catalog.js           # Validates manifests and builds dist/index.json
    └── pin-digests.js             # Resolves and pins @sha256 digests in manifests
```

## Adding an App

1. Copy the template:
   ```bash
   cp -r template apps/my-app
   ```
2. Configure `apps/my-app/manifest.json`:
   - `id`: unique kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`, 2-32 chars).
   - `category`: `productivity`, `collaboration`, `office`, `media`, `ai`, `utilities`, `security`, `system`, or `developer`.
   - `deploy.image`: public container image with an explicit version tag (no `:latest`), e.g. `ghcr.io/your-user/your-app:1.0.0`. CI pins the `@sha256:` digest on merge, or run `npm run pin my-app` locally.
   - `compatibility.fynncloud`: supported FynnCloud Server version range, e.g. `">=1.0.0 <2.0.0"`.
3. Add assets:
   - `icon.svg`: monochrome vector SVG (`fill="currentColor"`, no gradients or raster images).
   - `README.md`: short description and usage notes shown on the store page.
   - Optional `hero.{webp,png,jpg}` (minimum 1280x720) and up to 10 screenshots in `gallery/`.
   - Only `manifest.json`, `icon.svg`, `README.md`, the hero image, and `gallery/` are published to `dist/`.
4. Validate locally and open a pull request:
   ```bash
   npm test
   ```

For frontend host integration, see [`@fynncloud/app-bridge`](packages/app-bridge/README.md).

## Guidelines & Versioning

- **Containers**: run as a non-root user and expose port `8080` by default.
- **Permissions**: request only the scopes the app needs.
- **Compatibility**: `compatibility.fynncloud` accepts space-separated comparators (`>=`, `>`, `<=`, `<`, `=`; no `^`, `~`, or `||`). FynnCloud refuses to install or serve apps outside their declared range.
- **Immutability**: published versions in `apps/<id>/manifest.json` cannot be modified in place; bump `version` (SemVer) when changing the manifest. Docs and assets (`README.md`, `icon.svg`, hero, gallery) can be updated without a version bump.
