import { execFileSync, execSync } from "node:child_process";
import semver from "semver";
import {
  DigestIntegrityError,
  parseImageRef,
  resolveImageDigest,
  stripDigest
} from "./resolve-image-digest.js";
import { imageSize } from "image-size";
import Ajv2020 from "ajv/dist/2020.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const APPS_DIR = path.join(ROOT, "apps");
const SCHEMAS_DIR = path.join(ROOT, "schemas");
const DIST_DIR = path.join(ROOT, "dist");

const isDryRun = process.argv.includes("--dry-run");
const allowUnresolvedDigest = process.argv.includes("--allow-unresolved-digest");
const requireDigest = !allowUnresolvedDigest;

const HERO_CANDIDATES = ["hero.webp", "hero.png", "hero.jpg", "hero.jpeg"];
const GALLERY_DIR = "gallery";
const GALLERY_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const MAX_GALLERY_IMAGES = 10;
const LOCALES_DIR = "locales";
const LOCALE_FILE_REGEX = /^([a-z]{2}(?:-[A-Z]{2})?)\.json$/;
const MAX_LOCALE_FILES = 32;
const MAX_LOCALE_FILE_BYTES = 64 * 1024;

const publishedAssets = new Map();
const publishedManifests = new Map();

console.log("Building FynnCloud App Store Catalog...");

function getBaseBranch() {
  const baseBranch = process.env.GITHUB_BASE_REF
    ? `origin/${process.env.GITHUB_BASE_REF}`
    : (process.env.CHECK_BASE_REF || null);
  if (!baseBranch) return null;
  try {
    execSync(`git rev-parse --verify ${baseBranch}`, { stdio: "ignore" });
    return baseBranch;
  } catch {
    return null;
  }
}

const schemaPath = path.join(SCHEMAS_DIR, "app-manifest-v1.json");
const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
const localeSchemaPath = path.join(SCHEMAS_DIR, "app-locale-v1.json");
const localeSchema = JSON.parse(fs.readFileSync(localeSchemaPath, "utf8"));
const ajv = new Ajv2020({ allErrors: true });
const validateManifest = ajv.compile(schema);
const validateLocaleBundle = ajv.compile(localeSchema);

const appFolders = fs.readdirSync(APPS_DIR).filter((f) => {
  return fs.statSync(path.join(APPS_DIR, f)).isDirectory();
});

const catalogConfigPath = path.join(ROOT, "catalog.json");
const catalogConfig = fs.existsSync(catalogConfigPath)
  ? JSON.parse(fs.readFileSync(catalogConfigPath, "utf8"))
  : {};

const catalog = {
  version: 1,
  updated_at: new Date().toISOString(),
  total_apps: 0,
  featured: Array.isArray(catalogConfig.featured) ? catalogConfig.featured : [],
  categories: Array.isArray(catalogConfig.categories)
    ? catalogConfig.categories
    : [
        "productivity",
        "collaboration",
        "office",
        "media",
        "ai",
        "utilities",
        "security",
        "system",
        "developer"
      ],
  apps: []
};

function validateVersionImmutability(appId, manifest) {
  const baseBranch = getBaseBranch();
  if (!baseBranch) return;

  let baseManifestRaw;
  try {
    baseManifestRaw = execSync(`git show ${baseBranch}:apps/${appId}/manifest.json`, {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"]
    });
  } catch {
    return;
  }

  let baseManifest;
  try {
    baseManifest = JSON.parse(baseManifestRaw);
  } catch {
    return;
  }

  let manifestDiff = "";
  try {
    manifestDiff = execSync(`git diff --name-only ${baseBranch} -- apps/${appId}/manifest.json`, {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"]
    }).trim();
  } catch {
    return;
  }

  if (manifestDiff.length > 0) {
    const oldVersion = baseManifest.version;
    const newVersion = manifest.version;

    if (!semver.valid(newVersion)) {
      throw new Error(`[error] App "${appId}": Invalid SemVer version "${newVersion}".`);
    }

    if (semver.valid(oldVersion)) {
      if (semver.eq(newVersion, oldVersion)) {
        throw new Error(
          `[error] App "${appId}": Version "${newVersion}" is already published on ${baseBranch}. ` +
          `Published versions are immutable and cannot be modified. You must bump the version in manifest.json (e.g. to ${semver.inc(oldVersion, "patch")}).`
        );
      }

      if (semver.lt(newVersion, oldVersion)) {
        throw new Error(
          `[error] App "${appId}": Version cannot be downgraded from "${oldVersion}" to "${newVersion}".`
        );
      }
    }
  }
}

function validateAppSdkCompatibility(appId, appPath, manifest) {
  const declaredRange = manifest.compatibility?.fynncloud;
  if (!declaredRange) return;

  let sdkVersion = null;
  const pkgJsonPath = path.join(appPath, "package.json");
  if (fs.existsSync(pkgJsonPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
      const dep = pkg.dependencies?.["@fynncloud/app-bridge"] || pkg.devDependencies?.["@fynncloud/app-bridge"] ||
                  pkg.dependencies?.["@fynncloud/app-sdk"] || pkg.devDependencies?.["@fynncloud/app-sdk"];
      if (typeof dep === "string") {
        const min = semver.minVersion(dep);
        sdkVersion = min ? min.version : semver.coerce(dep)?.version || null;
      }
    } catch {}
  }

  if (!sdkVersion) {
    const candidateHtml = [
      path.join(appPath, "public", "index.html"),
      path.join(appPath, "index.html")
    ];
    for (const htmlPath of candidateHtml) {
      if (fs.existsSync(htmlPath)) {
        const content = fs.readFileSync(htmlPath, "utf8");
        const match = /@fynncloud\/(?:app-bridge|app-sdk)@([~^]?\d+\.\d+(?:\.\d+)?)/.exec(content);
        if (match) {
          const raw = match[1];
          const min = semver.minVersion(raw);
          sdkVersion = min ? min.version : semver.coerce(raw)?.version || null;
          if (sdkVersion) break;
        }
      }
    }
  }

  if (!sdkVersion) return;

  const minApi = semver.minVersion(declaredRange);
  if (!minApi) return;

  const sdkMajor = semver.major(sdkVersion);
  const sdkMinor = semver.minor(sdkVersion);
  const apiMajor = semver.major(minApi);
  const apiMinor = semver.minor(minApi);

  if (apiMajor < sdkMajor || (apiMajor === sdkMajor && apiMinor < sdkMinor)) {
    throw new Error(
      `[error] App "${appId}": Uses @fynncloud/app-bridge@${sdkVersion} (targeting FynnCloud ${sdkMajor}.${sdkMinor}.x), ` +
      `but manifest compatibility.fynncloud ("${declaredRange}") allows older versions (< ${sdkMajor}.${sdkMinor}.0). ` +
      `The app's minimum FynnCloud version must be at least ${sdkMajor}.${sdkMinor}.0.`
    );
  }
}

function git(args) {
  return execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 16 * 1024 * 1024
  });
}

let warnedShallow = false;

function findVersionReleaseDate(appId, version) {
  const rel = `apps/${appId}/manifest.json`;
  let commits;
  try {
    if (!warnedShallow && git(["rev-parse", "--is-shallow-repository"]).trim() === "true") {
      warnedShallow = true;
      console.warn("[warn] Shallow git checkout: release history is incomplete. Use fetch-depth: 0.");
    }
    commits = git(["log", "--format=%H%x09%cI", "--", rel])
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [sha, date] = line.split("\t");
        return { sha, date };
      });
  } catch {
    return null;
  }

  let releasedAt = null;
  for (const { sha, date } of commits) {
    let old;
    try {
      old = JSON.parse(git(["show", `${sha}:./${rel}`]));
    } catch {
      continue;
    }
    if (old?.version === version) {
      releasedAt = date;
    }
  }
  return releasedAt;
}

const MAX_ICON_SVG_BYTES = 64 * 1024;

function validateMonochromeSvg(svgPath, appId) {
  const rawBuffer = fs.readFileSync(svgPath);
  if (rawBuffer.byteLength > MAX_ICON_SVG_BYTES) {
    throw new Error(
      `[error] App "${appId}": "icon.svg" exceeds maximum allowed size (${rawBuffer.byteLength} bytes > ${MAX_ICON_SVG_BYTES} bytes).`
    );
  }

  const content = rawBuffer.toString("utf8");

  if (!content.includes("<svg")) {
    throw new Error(`[error] App "${appId}": "icon.svg" is not a valid SVG file.`);
  }

  const forbiddenTagMatch = content.match(
    /<(script|foreignObject|iframe|object|embed|style|use|animate|animateMotion|animateTransform|set|handler|a)\b/i
  );
  if (forbiddenTagMatch) {
    throw new Error(
      `[error] App "${appId}": "icon.svg" contains forbidden SVG/HTML element "<${forbiddenTagMatch[1]}>". ` +
      `App icons must be static vector glyphs without scripts, links, styles, animations, or embedded content.`
    );
  }

  if (/\bon[a-z]+\s*=/i.test(content)) {
    throw new Error(
      `[error] App "${appId}": "icon.svg" contains inline event handler attributes (on*), which are forbidden.`
    );
  }

  if (/(?:javascript|vbscript|data)\s*:/i.test(content) || /\b(?:xlink:)?href\s*=/i.test(content)) {
    throw new Error(
      `[error] App "${appId}": "icon.svg" contains forbidden URI or href references.`
    );
  }

  if (/<(linearGradient|radialGradient|filter|pattern|image)\b/i.test(content)) {
    throw new Error(
      `[error] App "${appId}": "icon.svg" contains gradients, filters, or embedded images. ` +
      `App icons must strictly be monochrome vector glyphs so they adapt cleanly to light and dark themes across FynnCloud.`
    );
  }

  const colorMatches = content.match(/(?:fill|stroke)\s*=\s*["']([^"']+)["']/gi) || [];
  const uniqueColors = new Set();
  for (const match of colorMatches) {
    const val = match.split("=")[1]?.replace(/["']/g, "").trim().toLowerCase();
    if (val && val !== "none" && val !== "transparent" && val !== "currentcolor") {
      uniqueColors.add(val);
    }
  }

  if (uniqueColors.size > 1) {
    throw new Error(
      `[error] App "${appId}": "icon.svg" contains multiple colors (${Array.from(uniqueColors).join(", ")}). ` +
      `App icons must strictly be monochrome vector glyphs using fill="currentColor" or a single tintable color.`
    );
  }
}

function collectGallery(appPath, appId, manifest) {
  const galleryPath = path.join(appPath, GALLERY_DIR);
  if (!fs.existsSync(galleryPath)) {
    if (Array.isArray(manifest.gallery) && manifest.gallery.length > 0) {
      throw new Error(`[error] App "${appId}": manifest.gallery is set but the "${GALLERY_DIR}/" directory does not exist.`);
    }
    return [];
  }

  const files = fs
    .readdirSync(galleryPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => entry.name);

  const unsupported = files.filter((f) => !GALLERY_EXTENSIONS.has(path.extname(f).toLowerCase()));
  if (unsupported.length > 0) {
    throw new Error(
      `[error] App "${appId}": unsupported file(s) in "${GALLERY_DIR}/": ${unsupported.join(", ")}. ` +
      `Gallery images must be ${Array.from(GALLERY_EXTENSIONS).join(", ")}.`
    );
  }

  let ordered = files.sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (Array.isArray(manifest.gallery)) {
    const missing = manifest.gallery.filter((f) => !files.includes(f));
    if (missing.length > 0) {
      throw new Error(`[error] App "${appId}": manifest.gallery references missing file(s) in "${GALLERY_DIR}/": ${missing.join(", ")}.`);
    }
    ordered = manifest.gallery;
  }

  if (ordered.length > MAX_GALLERY_IMAGES) {
    throw new Error(`[error] App "${appId}": gallery has ${ordered.length} images; the maximum is ${MAX_GALLERY_IMAGES}.`);
  }

  return ordered.map((file) => {
    let dimensions;
    try {
      dimensions = imageSize(fs.readFileSync(path.join(galleryPath, file)));
    } catch (err) {
      throw new Error(`[error] App "${appId}": Failed to read gallery image "${file}": ${err.message}`);
    }
    if (!dimensions.width || !dimensions.height) {
      throw new Error(`[error] App "${appId}": Unable to read dimensions of gallery image "${file}".`);
    }
    return { file, width: dimensions.width, height: dimensions.height };
  });
}

function collectLocales(appPath, appId, manifest) {
  const localesPath = path.join(appPath, LOCALES_DIR);
  if (!fs.existsSync(localesPath)) return [];

  const entries = fs
    .readdirSync(localesPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, "en"));

  if (entries.length > MAX_LOCALE_FILES) {
    throw new Error(`[error] App "${appId}": "${LOCALES_DIR}/" has ${entries.length} files; maximum is ${MAX_LOCALE_FILES}.`);
  }

  const declaredFileActions = new Set((manifest.hooks?.file_actions || []).map((a) => a.id));
  const declaredNewFiles = new Set((manifest.hooks?.new_file || []).map((n) => n.id));
  const declaredNotificationTopics = new Set((manifest.notifications?.topics || []).map((t) => t.id));
  const hasSearchHook = Boolean(manifest.hooks?.search);
  const declaredAIToolParams = new Map(
    (manifest.hooks?.ai_tools?.tools || []).map((t) => [
      t.name,
      new Set(Object.keys(t.parameters?.properties || {}))
    ])
  );
  const collected = [];

  for (const file of entries) {
    const match = LOCALE_FILE_REGEX.exec(file);
    if (!match) {
      throw new Error(
        `[error] App "${appId}": Invalid locale filename "${LOCALES_DIR}/${file}". ` +
        `Expected BCP-47 code such as "de.json", "fr.json", or "de-CH.json".`
      );
    }
    const localeCode = match[1];
    const fullPath = path.join(localesPath, file);
    const stat = fs.statSync(fullPath);
    if (stat.size > MAX_LOCALE_FILE_BYTES) {
      throw new Error(
        `[error] App "${appId}": "${LOCALES_DIR}/${file}" exceeds maximum size (${stat.size} bytes > ${MAX_LOCALE_FILE_BYTES} bytes).`
      );
    }

    let bundle;
    try {
      bundle = JSON.parse(fs.readFileSync(fullPath, "utf8"));
    } catch (err) {
      throw new Error(`[error] App "${appId}": Failed to parse "${LOCALES_DIR}/${file}": ${err.message}`);
    }

    if (!validateLocaleBundle(bundle)) {
      console.error(`[error] Locale schema validation errors for ${appId}/${LOCALES_DIR}/${file}:`, validateLocaleBundle.errors);
      throw new Error(`Locale schema validation failed for ${appId}/${LOCALES_DIR}/${file}`);
    }

    for (const actionId of Object.keys(bundle.hooks?.file_actions || {})) {
      if (!declaredFileActions.has(actionId)) {
        throw new Error(
          `[error] App "${appId}": "${LOCALES_DIR}/${file}" translates unknown file_action "${actionId}".`
        );
      }
    }

    for (const newFileId of Object.keys(bundle.hooks?.new_file || {})) {
      if (!declaredNewFiles.has(newFileId)) {
        throw new Error(
          `[error] App "${appId}": "${LOCALES_DIR}/${file}" translates unknown new_file hook "${newFileId}".`
        );
      }
    }

    if (bundle.hooks?.search && !hasSearchHook) {
      throw new Error(
        `[error] App "${appId}": "${LOCALES_DIR}/${file}" translates hooks.search, but manifest.json does not declare hooks.search.`
      );
    }

    for (const [toolName, toolLocale] of Object.entries(bundle.hooks?.ai_tools || {})) {
      const validParams = declaredAIToolParams.get(toolName);
      if (!validParams) {
        throw new Error(
          `[error] App "${appId}": "${LOCALES_DIR}/${file}" translates unknown ai_tools tool "${toolName}".`
        );
      }
      for (const fieldKey of Object.keys(toolLocale?.field_labels || {})) {
        if (!validParams.has(fieldKey)) {
          throw new Error(
            `[error] App "${appId}": "${LOCALES_DIR}/${file}" translates unknown parameter "${fieldKey}" in hooks.ai_tools.${toolName}.field_labels.`
          );
        }
      }
    }

    for (const topicId of Object.keys(bundle.notifications?.topics || {})) {
      if (!declaredNotificationTopics.has(topicId)) {
        throw new Error(
          `[error] App "${appId}": "${LOCALES_DIR}/${file}" translates unknown notification topic "${topicId}".`
        );
      }
    }

    collected.push({ locale: localeCode, file });
  }

  return collected;
}

for (const appId of appFolders) {
  const appPath = path.join(APPS_DIR, appId);
  const manifestPath = path.join(appPath, "manifest.json");

  if (!fs.existsSync(manifestPath)) {
    console.warn(`[warn] Skipping ${appId}: Missing manifest.json`);
    continue;
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  const isValid = validateManifest(manifest);
  if (!isValid) {
    console.error("[error] Schema validation errors for " + appId + ":", validateManifest.errors);
    for (const err of validateManifest.errors || []) {
      if (err.instancePath.includes("image") && err.keyword === "not") {
        console.error(`   Image policy violation: ${err.instancePath} cannot use ':latest' tag.`);
      }
    }
    throw new Error("Schema validation failed for " + appId);
  }

  for (const tool of manifest.hooks?.ai_tools?.tools || []) {
    const props = new Set(Object.keys(tool.parameters?.properties || {}));
    for (const field of tool.confirmation_fields || []) {
      if (!props.has(field)) {
        throw new Error(
          `[error] App "${appId}": hooks.ai_tools.${tool.name}.confirmation_fields references undeclared parameter "${field}".`
        );
      }
    }
  }

  if (manifest.notifications?.topics?.length) {
    const perms = new Set(manifest.permissions || []);
    if (!perms.has("notifications:send")) {
      throw new Error(
        `[error] App "${appId}": manifest declares notifications.topics without requesting the "notifications:send" permission.`
      );
    }
    const seenTopicIds = new Set();
    for (const topic of manifest.notifications.topics) {
      if (seenTopicIds.has(topic.id)) {
        throw new Error(
          `[error] App "${appId}": duplicate notification topic id "${topic.id}".`
        );
      }
      seenTopicIds.add(topic.id);
      if (topic.email_supported === false && topic.default_email && topic.default_email !== "off") {
        throw new Error(
          `[error] App "${appId}": notification topic "${topic.id}" has email_supported=false but default_email="${topic.default_email}".`
        );
      }
    }
  }

  if (manifest.id !== appId) {
    throw new Error(`[error] App ID mismatch: folder is "${appId}" but manifest.id is "${manifest.id}"`);
  }

  const idRegex = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  if (!idRegex.test(manifest.id)) {
    throw new Error(`[error] Invalid app ID "${manifest.id}". Must match kebab-case: ${idRegex}`);
  }

  validateVersionImmutability(appId, manifest);
  validateAppSdkCompatibility(appId, appPath, manifest);

  const targetImage = manifest.runtime?.image;
  if (typeof targetImage !== "string" || targetImage.trim() === "") {
    throw new Error(`[error] App "${appId}": manifest must specify a container image in "runtime.image"`);
  }

  if (/:latest($|@)/.test(targetImage)) {
    throw new Error(
      `[error] App "${appId}": runtime.image ("${targetImage}") cannot use :latest. ` +
      `Catalog apps must specify an immutable version tag (e.g. ":${manifest.version}") or sha256 digest.`
    );
  }

  const lastSlash = targetImage.lastIndexOf("/");
  const repoAndTag = lastSlash === -1 ? targetImage : targetImage.substring(lastSlash + 1);
  if (!repoAndTag.includes(":") && !repoAndTag.includes("@")) {
    throw new Error(
      `[error] App "${appId}": runtime.image ("${targetImage}") is missing an explicit version tag or digest. ` +
      `Untagged images default to :latest, which is disallowed.`
    );
  }

  const rasterIcons = ["icon.png", "icon.jpg", "icon.jpeg", "icon.webp"].filter(f => fs.existsSync(path.join(appPath, f)));
  if (rasterIcons.length > 0) {
    throw new Error(
      `[error] App "${appId}": Raster icons (${rasterIcons.join(", ")}) are not allowed. ` +
      `App icons must strictly be vector "icon.svg" to scale sharply across all FynnCloud UI surfaces.`
    );
  }

  const iconPath = path.join(appPath, "icon.svg");
  const hasIcon = fs.existsSync(iconPath);
  if (!hasIcon) {
    throw new Error(
      `[error] App "${appId}": Missing required "icon.svg". Every app must provide an "icon.svg" vector icon.`
    );
  }
  validateMonochromeSvg(iconPath, appId);
  const iconUrl = `/apps/${appId}/icon.svg`;
  const hasReadme = fs.existsSync(path.join(appPath, "README.md"));

  const heroFile = HERO_CANDIDATES.find(f => fs.existsSync(path.join(appPath, f))) || null;

  let heroDimensions = null;
  if (heroFile) {
    const heroPath = path.join(appPath, heroFile);
    let dimensions;
    try {
      dimensions = imageSize(fs.readFileSync(heroPath));
    } catch (err) {
      throw new Error(`[error] App "${appId}": Failed to read dimensions of hero image "${heroFile}": ${err.message}`);
    }

    const { width, height } = dimensions;
    if (!width || !height) {
      throw new Error(`[error] App "${appId}": Unable to read dimensions of hero image "${heroFile}".`);
    }

    if (width < 1280 || height < 720) {
      throw new Error(
        `[error] App "${appId}": Hero image "${heroFile}" is ${width}x${height}px. ` +
        `Hero images must be at least 1280x720 (recommended: 1920x1080).`
      );
    }

    heroDimensions = { width, height };
    console.log(`     Validated hero image (${width}x${height}px)`);
  }

  const heroUrl = heroFile ? `/apps/${appId}/${heroFile}` : null;

  const gallery = collectGallery(appPath, appId, manifest);
  if (gallery.length > 0) {
    console.log(`     Validated ${gallery.length} gallery image${gallery.length === 1 ? "" : "s"}`);
  }

  const localeFiles = collectLocales(appPath, appId, manifest);
  if (localeFiles.length > 0) {
    console.log(`     Validated ${localeFiles.length} locale${localeFiles.length === 1 ? "" : "s"} (${localeFiles.map((l) => l.locale).join(", ")})`);
  }
  const localesMap = localeFiles.length > 0
    ? Object.fromEntries(localeFiles.map((l) => [l.locale, `/apps/${appId}/${LOCALES_DIR}/${l.file}`]))
    : null;

  publishedAssets.set(appId, [
    "manifest.json",
    "icon.svg",
    ...(hasReadme ? ["README.md"] : []),
    ...(heroFile ? [heroFile] : []),
    ...gallery.map((g) => `${GALLERY_DIR}/${g.file}`),
    ...localeFiles.map((l) => `${LOCALES_DIR}/${l.file}`)
  ]);

  const baseImage = stripDigest(targetImage);
  const parsedTarget = parseImageRef(targetImage);
  const expectedArchitectures = manifest.runtime?.architectures || null;

  let resolvedImage = targetImage;
  let resolvedDigest = null;

  if (parsedTarget.alreadyPinned) {
    try {
      const res = await resolveImageDigest(targetImage, {
        expectedArchitectures,
        checkTagDrift: true
      });
      resolvedImage = res.pinnedImage;
      resolvedDigest = res.digest;
      console.log(`     Verified pinned ${res.digest.substring(0, 19)}...`);

      if (res.tagDrifted) {
        const driftMsg =
          `Tag drift for "${appId}@${manifest.version}": "${baseImage}" now points to ` +
          `${res.tagDigest} on the registry, but manifest.json is pinned to ${res.digest}.`;
        if (getBaseBranch()) {
          throw new DigestIntegrityError(driftMsg);
        }
        console.warn(`     [warn] ${driftMsg}`);
      }
    } catch (err) {
      if (err instanceof DigestIntegrityError || requireDigest) {
        throw new Error(
          `[error] App "${appId}": Failed to verify pinned image "${targetImage}": ${err.message}`
        );
      }
      resolvedImage = targetImage;
      resolvedDigest = parsedTarget.digest;
      console.warn(
        `     [warn] Could not reach registry to re-verify pinned digest for "${appId}@${manifest.version}" ` +
          `(${err.message}); keeping committed pin ${parsedTarget.digest.substring(0, 19)}...`
      );
    }
  } else {
    try {
      const res = await resolveImageDigest(targetImage, { expectedArchitectures });
      resolvedImage = res.pinnedImage;
      resolvedDigest = res.digest;
      console.log(`     Verified ${res.digest.substring(0, 19)}... (unpinned in manifest.json)`);
    } catch (err) {
      if (err instanceof DigestIntegrityError || requireDigest) {
        throw new Error(
          `[error] App "${appId}": Could not verify image "${targetImage}" (${err.message}). ` +
            `Make sure the image has been pushed to the container registry and is publicly accessible. ` +
            `(Pass --allow-unresolved-digest to skip this check during offline local runs.)`
        );
      }
      console.warn(`     [warn] Registry digest lookup failed for ${targetImage} (keeping tag): ${err.message}`);
    }
  }

  const currentManifest = {
    ...manifest,
    runtime: { ...manifest.runtime, image: resolvedImage }
  };

  publishedManifests.set(appId, currentManifest);
  const releasedAt = findVersionReleaseDate(appId, manifest.version);

  const appEntry = {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    released_at: releasedAt,
    description: manifest.description || "",
    author: manifest.author || "FynnCloud Community",
    category: manifest.category || "productivity",
    icon: manifest.icon || null,
    icon_url: iconUrl,
    hero_url: heroUrl,
    hero_dimensions: heroDimensions,
    gallery: gallery.map((g) => `/apps/${appId}/${GALLERY_DIR}/${g.file}`),
    ...(localesMap ? { locales: localesMap } : {}),
    readme_url: hasReadme ? `/apps/${appId}/README.md` : null,
    image: resolvedImage,
    digest: resolvedDigest,
    compatibility: manifest.compatibility || null,
    manifest: currentManifest
  };

  catalog.apps.push(appEntry);
  const rangeDisplay = manifest.compatibility?.fynncloud || "unspecified";
  console.log(`  ${manifest.id} (v${manifest.version}) [${manifest.category}] ${rangeDisplay}`);
}

catalog.total_apps = catalog.apps.length;

const knownIds = new Set(catalog.apps.map((a) => a.id));
for (const featuredId of catalog.featured) {
  if (!knownIds.has(featuredId)) {
    throw new Error(`[error] catalog.json: featured app "${featuredId}" does not exist in apps/.`);
  }
}

if (!isDryRun) {
  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.rmSync(path.join(DIST_DIR, "apps"), { recursive: true, force: true });
  fs.rmSync(path.join(DIST_DIR, "schemas"), { recursive: true, force: true });
  fs.mkdirSync(path.join(DIST_DIR, "schemas"), { recursive: true });
  fs.mkdirSync(path.join(DIST_DIR, "apps"), { recursive: true });

  fs.writeFileSync(path.join(DIST_DIR, "index.json"), JSON.stringify(catalog, null, 2));
  fs.copyFileSync(schemaPath, path.join(DIST_DIR, "schemas", "app-manifest-v1.json"));
  fs.copyFileSync(localeSchemaPath, path.join(DIST_DIR, "schemas", "app-locale-v1.json"));

  for (const [appId, relPaths] of publishedAssets) {
    const srcDir = path.join(APPS_DIR, appId);
    const destDir = path.join(DIST_DIR, "apps", appId);
    for (const rel of relPaths) {
      const dest = path.join(destDir, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (rel === "manifest.json" && publishedManifests.has(appId)) {
        fs.writeFileSync(dest, JSON.stringify(publishedManifests.get(appId), null, 2) + "\n");
      } else {
        fs.copyFileSync(path.join(srcDir, rel), dest);
      }
    }
  }

  fs.writeFileSync(path.join(DIST_DIR, ".nojekyll"), "");

  console.log(`\nGenerated dist/index.json with ${catalog.total_apps} apps.`);
} else {
  console.log(`\nValidation successful for ${catalog.total_apps} apps (Dry Run).`);
}
