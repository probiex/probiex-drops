const ALLOWED_EVENTS = new Set([
  "page_view",
  "post_url_submit",
  "follow_click",
  "resource_open",
  "download_click"
]);

export function parseXStatusUrl(raw) {
  const input = String(raw || "").trim();
  if (!input) return { url: "", postId: "", handle: "" };
  try {
    const normalized = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const u = new URL(normalized);
    const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^mobile\./, "");
    if (host !== "x.com" && host !== "twitter.com") {
      return { url: "", postId: "", handle: "" };
    }
    const parts = u.pathname.split("/").filter(Boolean);
    let postId = "";
    let handle = "";
    if (parts.length >= 3 && parts[1] === "status" && /^\d{5,25}$/.test(parts[2])) {
      handle = parts[0].toLowerCase() === "i" ? "" : parts[0].slice(0, 32);
      postId = parts[2];
    } else if (parts.length >= 4 && parts[0] === "i" && parts[1] === "web" && parts[2] === "status" && /^\d{5,25}$/.test(parts[3])) {
      postId = parts[3];
    }
    if (!postId) return { url: "", postId: "", handle: "" };
    return {
      url: `https://x.com/${handle || "i"}/status/${postId}`,
      postId,
      handle
    };
  } catch {
    return { url: "", postId: "", handle: "" };
  }
}

export function normalizeEventPayload(body, headers = new Headers()) {
  const eventType = String(body?.event_type || "").trim();
  const slug = String(body?.slug || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 64);
  if (!ALLOWED_EVENTS.has(eventType)) {
    return { ok: false, error: "Invalid event_type" };
  }
  if (!slug) {
    return { ok: false, error: "Missing slug" };
  }
  const campaign = String(body?.campaign || "direct").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "direct";
  const parsedX = parseXStatusUrl(body?.x_post_url);
  const referrer = String(body?.referrer || headers.get("referer") || "").slice(0, 256);
  const userAgent = String(headers.get("user-agent") || "").slice(0, 200);

  return {
    ok: true,
    record: {
      event_type: eventType,
      slug,
      campaign,
      x_post_url: parsedX.url,
      x_post_id: parsedX.postId,
      x_post_handle: parsedX.handle,
      referrer,
      user_agent: userAgent,
      created_at: new Date().toISOString()
    }
  };
}

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const normalized = normalizeEventPayload(body, context.request.headers);
  if (!normalized.ok) {
    return Response.json({ ok: false, error: normalized.error }, { status: 400 });
  }

  const rec = normalized.record;
  let persisted = false;

  if (context.env && context.env.DB) {
    try {
      await context.env.DB.prepare(
        `INSERT INTO drop_events
          (event_type, slug, campaign, x_post_url, x_post_id, x_post_handle, referrer, user_agent, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          rec.event_type,
          rec.slug,
          rec.campaign,
          rec.x_post_url,
          rec.x_post_id,
          rec.x_post_handle,
          rec.referrer,
          rec.user_agent,
          rec.created_at
        )
        .run();
      persisted = true;
    } catch (err) {
      console.error("D1 insert failed", err);
    }
  } else {
    console.log(JSON.stringify({ kind: "probiex_drop_event", ...rec }));
  }

  return Response.json({
    ok: true,
    persisted,
    x_post_id: rec.x_post_id || null
  });
}
