import crypto from "node:crypto";

const ACCEPT_HEADERS = [
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json",
  "application/vnd.oci.image.manifest.v1+json",
  "application/vnd.docker.distribution.manifest.v2+json"
].join(", ");

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_MANIFEST_BYTES = 10 * 1024 * 1024;
const SHA256_DIGEST_RE = /^sha256:[a-f0-9]{64}$/;

export class DigestIntegrityError extends Error {
  constructor(message) {
    super(message);
    this.name = "DigestIntegrityError";
  }
}

export function isValidSha256Digest(digest) {
  return typeof digest === "string" && SHA256_DIGEST_RE.test(digest.trim().toLowerCase());
}

export function stripDigest(imageRef) {
  if (typeof imageRef !== "string") return "";
  const trimmed = imageRef.trim();
  const atIdx = trimmed.indexOf("@");
  return atIdx === -1 ? trimmed : trimmed.substring(0, atIdx);
}

export function parseImageRef(imageRef) {
  let registry = "registry-1.docker.io";
  let namePart = imageRef.trim();
  let tag = null;
  let digest = null;
  let reference = "latest";
  let alreadyPinned = false;

  const atIdx = namePart.indexOf("@");
  if (atIdx !== -1) {
    digest = namePart.substring(atIdx + 1).trim().toLowerCase();
    reference = digest;
    namePart = namePart.substring(0, atIdx);
    alreadyPinned = true;
    const colonIdx = namePart.lastIndexOf(":");
    const slashIdx = namePart.lastIndexOf("/");
    if (colonIdx > slashIdx) {
      tag = namePart.substring(colonIdx + 1);
      namePart = namePart.substring(0, colonIdx);
    }
  } else {
    const colonIdx = namePart.lastIndexOf(":");
    const slashIdx = namePart.lastIndexOf("/");
    if (colonIdx > slashIdx) {
      tag = namePart.substring(colonIdx + 1);
      reference = tag;
      namePart = namePart.substring(0, colonIdx);
    }
  }

  let repo = namePart;
  const firstSlash = repo.indexOf("/");
  if (firstSlash !== -1) {
    const domain = repo.substring(0, firstSlash);
    if (domain.includes(".") || domain.includes(":") || domain === "localhost") {
      registry = domain;
      repo = repo.substring(firstSlash + 1);
    }
  }

  if (registry === "docker.io" || registry === "registry-1.docker.io") {
    registry = "registry-1.docker.io";
    if (!repo.includes("/")) {
      repo = `library/${repo}`;
    }
  }

  return { registry, repo, tag, digest, reference, alreadyPinned };
}

async function fetchManifestGet(manifestUrl, repo, timeoutMs) {
  const headers = { Accept: ACCEPT_HEADERS };

  let res = await fetch(manifestUrl, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(timeoutMs)
  });

  if (res.status === 401) {
    const authHeader = res.headers.get("www-authenticate");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const realmMatch = authHeader.match(/realm="([^"]+)"/);
      const serviceMatch = authHeader.match(/service="([^"]+)"/);
      const scopeMatch = authHeader.match(/scope="([^"]+)"/);

      if (realmMatch) {
        const authUrl = new URL(realmMatch[1]);
        if (serviceMatch) authUrl.searchParams.set("service", serviceMatch[1]);
        if (scopeMatch) authUrl.searchParams.set("scope", scopeMatch[1]);
        else authUrl.searchParams.set("scope", `repository:${repo}:pull`);

        const tokenRes = await fetch(authUrl.toString(), {
          signal: AbortSignal.timeout(timeoutMs)
        });

        if (!tokenRes.ok) {
          throw new Error(
            `Registry token request failed (HTTP ${tokenRes.status}): image may be private or non-existent`
          );
        }

        const tokenData = await tokenRes.json();
        const token = tokenData.token || tokenData.access_token;
        if (!token) {
          throw new Error("Registry token endpoint did not return an access token");
        }

        headers["Authorization"] = `Bearer ${token}`;
        res = await fetch(manifestUrl, {
          method: "GET",
          headers,
          signal: AbortSignal.timeout(timeoutMs)
        });
      }
    }
  }

  return res;
}

function validateAndInspectManifest(rawBytes) {
  let parsed;
  try {
    parsed = JSON.parse(rawBytes.toString("utf8"));
  } catch (err) {
    throw new DigestIntegrityError(`Registry returned non-JSON manifest payload: ${err.message}`);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new DigestIntegrityError("Registry returned an invalid manifest object");
  }

  if (parsed.schemaVersion !== 2) {
    throw new DigestIntegrityError(
      `Unsupported OCI/Docker manifest schemaVersion: ${String(parsed.schemaVersion)}`
    );
  }

  if (Array.isArray(parsed.manifests)) {
    if (parsed.manifests.length === 0) {
      throw new DigestIntegrityError("Image index contains no manifests");
    }

    const archSet = new Set();
    for (const entry of parsed.manifests) {
      if (!entry || !isValidSha256Digest(entry.digest)) {
        throw new DigestIntegrityError(
          `Image index entry is missing a valid sha256 digest: ${JSON.stringify(entry?.digest)}`
        );
      }
      const platform = entry.platform;
      if (
        platform &&
        platform.os === "linux" &&
        typeof platform.architecture === "string" &&
        platform.architecture !== "" &&
        platform.architecture !== "unknown"
      ) {
        const arch = platform.variant
          ? `${platform.architecture}/${platform.variant}`
          : platform.architecture;
        archSet.add(arch);
      }
    }

    return { architectures: Array.from(archSet).sort() };
  }

  if (parsed.config && Array.isArray(parsed.layers)) {
    if (!isValidSha256Digest(parsed.config.digest)) {
      throw new DigestIntegrityError("Image manifest config is missing a valid sha256 digest");
    }
    if (parsed.layers.length === 0) {
      throw new DigestIntegrityError("Image manifest contains no layers");
    }
    for (const layer of parsed.layers) {
      if (!layer || !isValidSha256Digest(layer.digest)) {
        throw new DigestIntegrityError("Image manifest layer is missing a valid sha256 digest");
      }
    }
    return { architectures: null };
  }

  throw new DigestIntegrityError(
    "Registry payload is neither a valid OCI/Docker image index nor an image manifest"
  );
}

async function fetchAndHashManifest(registry, repo, reference, { timeoutMs, retries }) {
  const manifestUrl = `https://${registry}/v2/${repo}/manifests/${reference}`;
  let lastError = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchManifestGet(manifestUrl, repo, timeoutMs);

      if (!res.ok) {
        if (RETRYABLE_STATUSES.has(res.status) && attempt < retries) {
          lastError = new Error(`HTTP ${res.status} ${res.statusText}`);
          continue;
        }
        if (res.status === 401 || res.status === 403) {
          throw new Error(
            `Registry denied anonymous pull (HTTP ${res.status}): ensure the image exists and is public`
          );
        }
        if (res.status === 404) {
          throw new Error(`Image, tag, or digest "${reference}" not found in registry (HTTP 404)`);
        }
        throw new Error(`Registry returned HTTP ${res.status} ${res.statusText}`.trim());
      }

      const contentLengthHeader = res.headers.get("content-length");
      if (contentLengthHeader && Number(contentLengthHeader) > MAX_MANIFEST_BYTES) {
        throw new DigestIntegrityError(
          `Registry manifest exceeds ${MAX_MANIFEST_BYTES} byte limit`
        );
      }

      const rawBytes = Buffer.from(await res.arrayBuffer());
      if (rawBytes.length === 0) {
        throw new DigestIntegrityError("Registry returned an empty manifest body");
      }
      if (rawBytes.length > MAX_MANIFEST_BYTES) {
        throw new DigestIntegrityError(
          `Registry manifest exceeds ${MAX_MANIFEST_BYTES} byte limit`
        );
      }

      const computedDigest = `sha256:${crypto.createHash("sha256").update(rawBytes).digest("hex")}`;

      const rawHeaderDigest = res.headers.get("docker-content-digest")?.trim().toLowerCase() || null;
      if (rawHeaderDigest) {
        if (!isValidSha256Digest(rawHeaderDigest)) {
          throw new DigestIntegrityError(
            `Registry returned unsupported docker-content-digest algorithm: "${rawHeaderDigest}"`
          );
        }
        if (rawHeaderDigest !== computedDigest) {
          throw new DigestIntegrityError(
            `Registry digest mismatch: docker-content-digest header (${rawHeaderDigest}) ` +
              `does not match SHA-256 of manifest bytes (${computedDigest})`
          );
        }
      }

      const { architectures } = validateAndInspectManifest(rawBytes);

      return { digest: computedDigest, architectures };
    } catch (err) {
      if (err instanceof DigestIntegrityError) {
        throw err;
      }
      lastError = err;
      const isRetryableNetworkErr =
        err?.name === "TimeoutError" ||
        err?.name === "AbortError" ||
        err?.cause?.code === "ECONNRESET" ||
        err?.cause?.code === "ETIMEDOUT";
      if (attempt < retries && isRetryableNetworkErr) {
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error(`Failed to fetch manifest for "${repo}@${reference}"`);
}

export async function resolveImageDigest(imageRef, options = {}) {
  const {
    timeoutMs = 15000,
    retries = 1,
    expectedArchitectures = null,
    checkTagDrift = false
  } = options;

  if (!imageRef || typeof imageRef !== "string") {
    throw new Error("Invalid image reference");
  }

  const parsed = parseImageRef(imageRef);
  const { registry, repo, tag, alreadyPinned } = parsed;

  if (alreadyPinned && !isValidSha256Digest(parsed.digest)) {
    throw new DigestIntegrityError(
      `Pinned image "${imageRef}" uses an invalid or unsupported digest (only sha256 is supported)`
    );
  }

  const targetDigest = alreadyPinned ? parsed.digest : null;
  const fetchRef = targetDigest || parsed.reference;

  const result = await fetchAndHashManifest(registry, repo, fetchRef, { timeoutMs, retries });

  if (targetDigest && result.digest !== targetDigest) {
    throw new DigestIntegrityError(
      `Digest mismatch for "${imageRef}": expected ${targetDigest}, actual SHA-256 is ${result.digest}`
    );
  }

  if (
    Array.isArray(expectedArchitectures) &&
    expectedArchitectures.length > 0 &&
    Array.isArray(result.architectures)
  ) {
    const missing = expectedArchitectures.filter((arch) => !result.architectures.includes(arch));
    if (missing.length > 0) {
      throw new DigestIntegrityError(
        `Image "${imageRef}" is missing declared architecture(s): ${missing.join(", ")} ` +
          `(found: ${result.architectures.join(", ") || "none"})`
      );
    }
  }

  let tagDrifted = false;
  let tagDigest = null;
  if (checkTagDrift && targetDigest && tag) {
    try {
      const tagRes = await fetchAndHashManifest(registry, repo, tag, { timeoutMs, retries: 0 });
      tagDigest = tagRes.digest;
      if (tagRes.digest !== targetDigest) {
        tagDrifted = true;
      }
    } catch {}
  }

  const pinnedImage = `${stripDigest(imageRef)}@${result.digest}`;

  return {
    pinnedImage,
    digest: result.digest,
    alreadyPinned,
    architectures: result.architectures,
    tagDrifted,
    tagDigest
  };
}
