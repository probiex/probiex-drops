#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const defaultCatalogPath = path.join(rootDir, "data/drops-catalog.json");
const defaultResourcesPath = path.join(rootDir, "public/resources.js");

export function validateDropEntry(drop) {
  if (!drop || typeof drop !== "object") throw new Error("Drop must be an object");
  if (!/^[a-z0-9-]{2,64}$/.test(String(drop.slug || ""))) {
    throw new Error(`Invalid drop slug: ${drop.slug}`);
  }
  if (!drop.title || !drop.headline || !drop.summary) {
    throw new Error(`Drop ${drop.slug} missing title, headline, or summary`);
  }
  if (drop.type === "vault") {
    if (!Array.isArray(drop.vaultItems) || drop.vaultItems.length === 0) {
      throw new Error(`Vault drop ${drop.slug} must have vaultItems`);
    }
    for (const item of drop.vaultItems) {
      if (!/^https:\/\//.test(String(item.url || ""))) {
        throw new Error(`Vault item ${item.name} has invalid URL`);
      }
    }
  } else if (!/^https:\/\//.test(String(drop.targetUrl || ""))) {
    throw new Error(`Redirect drop ${drop.slug} missing valid https targetUrl`);
  }
  const serialized = JSON.stringify(drop);
  if (serialized.includes("\u2014")) {
    throw new Error(`Drop ${drop.slug} contains an em dash`);
  }
}

export function renderResourcesJs(catalog) {
  if (!catalog || !catalog.creator || !Array.isArray(catalog.drops)) {
    throw new Error("Catalog JSON must include creator and drops[]");
  }
  const seenSlugs = new Set();
  for (const drop of catalog.drops) {
    validateDropEntry(drop);
    if (seenSlugs.has(drop.slug)) {
      throw new Error(`Duplicate drop slug in catalog: ${drop.slug}`);
    }
    seenSlugs.add(drop.slug);
  }

  return `// Auto-generated from data/drops-catalog.json by scripts/sync-resources.mjs
export const CREATOR = ${JSON.stringify(catalog.creator, null, 2)};

export const WAIT_SECONDS = ${Number(catalog.waitSeconds || 5)};

export const DROPS = ${JSON.stringify(catalog.drops, null, 2)};

export function getDropBySlug(slug) {
  if (!slug) return null;
  const clean = String(slug).trim().toLowerCase().replace(/^\\/+|\\/+$/g, "");
  return DROPS.find((item) => item.slug === clean) || null;
}

export function parseXPostUrl(raw) {
  const input = String(raw || "").trim();
  if (!input) {
    return { valid: false, empty: true, normalizedUrl: "", postId: "", handle: "" };
  }

  let parsed;
  try {
    const withProtocol = /^https?:\\/\\//i.test(input) ? input : \`https://\${input}\`;
    parsed = new URL(withProtocol);
  } catch {
    return { valid: false, empty: false, normalizedUrl: "", postId: "", handle: "" };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\\./, "").replace(/^mobile\\./, "");
  if (host !== "x.com" && host !== "twitter.com") {
    return { valid: false, empty: false, normalizedUrl: "", postId: "", handle: "" };
  }

  const parts = parsed.pathname.split("/").filter(Boolean);
  let postId = "";
  let handle = "";

  if (parts.length >= 3 && parts[1] === "status" && /^\\d{5,25}$/.test(parts[2])) {
    handle = parts[0].toLowerCase() === "i" ? "" : parts[0];
    postId = parts[2];
  } else if (parts.length >= 4 && parts[0] === "i" && parts[1] === "web" && parts[2] === "status" && /^\\d{5,25}$/.test(parts[3])) {
    postId = parts[3];
  }

  if (!postId) {
    return { valid: false, empty: false, normalizedUrl: "", postId: "", handle: "" };
  }

  const canonicalHandle = handle || "i";
  return {
    valid: true,
    empty: false,
    normalizedUrl: \`https://x.com/\${canonicalHandle}/status/\${postId}\`,
    postId,
    handle
  };
}
`;
}

export function syncResources({
  catalogPath = defaultCatalogPath,
  resourcesPath = defaultResourcesPath
} = {}) {
  const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
  const output = renderResourcesJs(catalog);
  fs.writeFileSync(resourcesPath, output, "utf8");
  return { count: catalog.drops.length, resourcesPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = syncResources();
  console.log(`Synced ${res.count} drops to ${res.resourcesPath}`);
}
