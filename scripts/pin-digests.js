#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DigestIntegrityError,
  parseImageRef,
  resolveImageDigest,
  stripDigest
} from "./resolve-image-digest.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const APPS_DIR = path.join(ROOT, "apps");

const args = process.argv.slice(2);
const skipUnresolved = args.includes("--skip-unresolved");
const filterApps = new Set(args.filter((a) => !a.startsWith("-")));

const appFolders = fs
  .readdirSync(APPS_DIR)
  .filter((f) => fs.statSync(path.join(APPS_DIR, f)).isDirectory())
  .sort((a, b) => a.localeCompare(b, "en"));

const selectedApps =
  filterApps.size > 0 ? appFolders.filter((id) => filterApps.has(id)) : appFolders;

if (filterApps.size > 0) {
  for (const reqId of filterApps) {
    if (!appFolders.includes(reqId)) {
      throw new Error(`Unknown app "${reqId}" (not found in apps/)`);
    }
  }
}

let pinned = 0;
let verified = 0;
let skipped = 0;
let drifted = 0;

for (const appId of selectedApps) {
  const manifestPath = path.join(APPS_DIR, appId, "manifest.json");
  if (!fs.existsSync(manifestPath)) continue;

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const usesDeployImage = typeof manifest.deploy?.image === "string";
  const targetImage = usesDeployImage ? manifest.deploy.image : manifest.image;
  if (!targetImage) {
    throw new Error(`App "${appId}": missing deploy.image`);
  }

  const parsed = parseImageRef(targetImage);
  const label = `${manifest.id}@${manifest.version}`;
  const expectedArchitectures = manifest.deploy?.architectures || null;

  if (parsed.alreadyPinned) {
    try {
      const res = await resolveImageDigest(targetImage, {
        expectedArchitectures,
        checkTagDrift: true
      });
      verified++;
      if (res.tagDrifted) {
        drifted++;
        console.warn(
          `[warn] ${label}: tag drift detected: "${stripDigest(targetImage)}" now points to ${res.tagDigest}, ` +
            `keeping pinned ${res.digest}`
        );
      } else {
        console.log(`[ok]   ${label}: verified ${res.digest.slice(0, 19)}...`);
      }
    } catch (err) {
      if (err instanceof DigestIntegrityError || !skipUnresolved) {
        throw new Error(`[error] ${label}: failed to verify pinned digest (${err.message})`);
      }
      skipped++;
      console.warn(`[warn] ${label}: could not reach registry to re-verify pinned digest: ${err.message}`);
    }
    continue;
  }

  try {
    const res = await resolveImageDigest(targetImage, { expectedArchitectures });
    if (usesDeployImage) {
      manifest.deploy.image = res.pinnedImage;
    } else {
      manifest.image = res.pinnedImage;
    }
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    pinned++;
    console.log(
      `[pin]  ${label}: pinned ${res.digest.slice(0, 19)}... in apps/${appId}/manifest.json` +
        (res.architectures ? ` [${res.architectures.join(", ")}]` : "")
    );
  } catch (err) {
    if (err instanceof DigestIntegrityError || !skipUnresolved) {
      throw new Error(`[error] ${label} (${targetImage}): ${err.message}`);
    }
    skipped++;
    console.warn(`[skip] ${label} (${targetImage}): ${err.message}`);
  }
}

console.log(`\nDone (${pinned} newly pinned, ${verified} verified, ${skipped} skipped).`);
if (drifted > 0) {
  console.warn(
    `[warn] ${drifted} pinned release(s) had upstream tag drift; existing digests were preserved.`
  );
}
