import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { DROPS, getDropBySlug, parseXPostUrl } from "../public/resources.js";
import { normalizeEventPayload, parseXStatusUrl, onRequestPost } from "../functions/api/track.js";
import { summarizeEvents, onRequestGet } from "../functions/api/stats.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

test("getDropBySlug resolves configured drops cleanly", () => {
  const drop = getDropBySlug("/agent-guardrails/");
  assert.ok(drop);
  assert.equal(drop.slug, "agent-guardrails");
  assert.equal(drop.status, "live");
  assert.equal(getDropBySlug("does-not-exist"), null);
});

test("parseXPostUrl extracts canonical URL, handle, and status ID", () => {
  const standard = parseXPostUrl("https://x.com/probiex007/status/2130978184296595546?s=20");
  assert.equal(standard.valid, true);
  assert.equal(standard.handle, "probiex007");
  assert.equal(standard.postId, "2130978184296595546");
  assert.equal(standard.normalizedUrl, "https://x.com/probiex007/status/2130978184296595546");

  const mobile = parseXPostUrl("mobile.twitter.com/probiex007/status/2114340669737312268");
  assert.equal(mobile.valid, true);
  assert.equal(mobile.postId, "2114340669737312268");

  const webStatus = parseXPostUrl("https://x.com/i/web/status/2114340669737312268");
  assert.equal(webStatus.valid, true);
  assert.equal(webStatus.postId, "2114340669737312268");

  const invalid = parseXPostUrl("https://example.com/not-x");
  assert.equal(invalid.valid, false);
  assert.equal(invalid.empty, false);

  const empty = parseXPostUrl("   ");
  assert.equal(empty.valid, false);
  assert.equal(empty.empty, true);
});

test("track worker validates events and extracts X attribution", async () => {
  const bad = normalizeEventPayload({ event_type: "hack", slug: "agent-guardrails" });
  assert.equal(bad.ok, false);

  const parsed = parseXStatusUrl("https://x.com/probiex007/status/2130976568524845165");
  assert.equal(parsed.postId, "2130976568524845165");
  assert.equal(parsed.handle, "probiex007");

  const inserted = [];
  const mockDb = {
    prepare() {
      return {
        bind(...args) {
          return {
            async run() {
              inserted.push(args);
              return { success: true };
            }
          };
        }
      };
    }
  };

  const req = new Request("https://probiex-drops.pages.dev/api/track", {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "TestRunner/1.0" },
    body: JSON.stringify({
      event_type: "post_url_submit",
      slug: "agent-guardrails",
      campaign: "launch1",
      x_post_url: "https://x.com/probiex007/status/2130976568524845165"
    })
  });

  const res = await onRequestPost({ request: req, env: { DB: mockDb } });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.persisted, true);
  assert.equal(json.x_post_id, "2130976568524845165");
  assert.equal(inserted.length, 1);
});

test("stats worker calculates campaign funnel rates and enforces optional ADMIN_TOKEN", async () => {
  const summary = summarizeEvents([
    { slug: "agent-guardrails", campaign: "launch1", event_type: "page_view", count: 100 },
    { slug: "agent-guardrails", campaign: "launch1", event_type: "follow_click", count: 35 },
    { slug: "agent-guardrails", campaign: "launch1", event_type: "resource_open", count: 80 },
    { slug: "agent-guardrails", campaign: "launch1", event_type: "download_click", count: 62 }
  ]);
  assert.equal(summary.length, 1);
  assert.equal(summary[0].follow_ctr_pct, 35);
  assert.equal(summary[0].open_rate_pct, 80);
  assert.equal(summary[0].download_rate_pct, 62);

  const unauthRes = await onRequestGet({
    request: new Request("https://probiex-drops.pages.dev/api/stats"),
    env: { ADMIN_TOKEN: "secret123" }
  });
  assert.equal(unauthRes.status, 401);

  const authRes = await onRequestGet({
    request: new Request("https://probiex-drops.pages.dev/api/stats", {
      headers: { Authorization: "Bearer secret123" }
    }),
    env: { ADMIN_TOKEN: "secret123" }
  });
  assert.equal(authRes.status, 200);
});

test("public copy has zero em dashes and all drops have valid slugs and targets", () => {
  assert.ok(DROPS.length >= 9);
  for (const drop of DROPS) {
    assert.match(drop.slug, /^[a-z0-9-]+$/);
    if (drop.type === "vault") {
      assert.ok(Array.isArray(drop.vaultItems) && drop.vaultItems.length >= 3, `Vault ${drop.slug} missing items`);
      for (const item of drop.vaultItems) {
        assert.match(item.url, /^https:\/\//);
      }
    } else {
      assert.match(drop.targetUrl, /^https:\/\//);
    }
  }
  const files = ["public/index.html", "public/app.js", "public/resources.js"];
  for (const rel of files) {
    const content = fs.readFileSync(path.join(rootDir, rel), "utf8");
    assert.equal(content.includes("\u2014"), false, `Em dash found in ${rel}`);
    assert.equal(content.includes("Already following"), false, `Bypass link found in ${rel}`);
  }
});
