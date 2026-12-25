export function summarizeEvents(rows) {
  const byCampaign = new Map();

  for (const row of rows) {
    const slug = row.slug || "unknown";
    const campaign = row.campaign || "direct";
    const key = `${slug}::${campaign}`;
    if (!byCampaign.has(key)) {
      byCampaign.set(key, {
        slug,
        campaign,
        page_view: 0,
        post_url_submit: 0,
        follow_click: 0,
        resource_open: 0,
        download_click: 0
      });
    }
    const bucket = byCampaign.get(key);
    const count = Number(row.count ?? 1);
    if (Object.prototype.hasOwnProperty.call(bucket, row.event_type)) {
      bucket[row.event_type] += count;
    }
  }

  return Array.from(byCampaign.values()).map((entry) => {
    const views = entry.page_view || 0;
    const pct = (num) => (views > 0 ? Number(((num / views) * 100).toFixed(1)) : 0);
    return {
      ...entry,
      follow_ctr_pct: pct(entry.follow_click),
      open_rate_pct: pct(entry.resource_open),
      download_rate_pct: pct(entry.download_click)
    };
  });
}

export async function onRequestGet(context) {
  const requiredToken = context.env?.ADMIN_TOKEN;
  if (requiredToken) {
    const url = new URL(context.request.url);
    const authHeader = context.request.headers.get("authorization") || "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const queryToken = url.searchParams.get("token") || "";
    if (bearer !== requiredToken && queryToken !== requiredToken) {
      return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
  }

  if (!context.env || !context.env.DB) {
    return Response.json({
      ok: true,
      persisted: false,
      message: "D1 database is not bound yet. Bind DB in wrangler.toml to store persistent campaign funnels.",
      campaigns: []
    });
  }

  const result = await context.env.DB.prepare(
    `SELECT slug, campaign, event_type, COUNT(*) AS count
     FROM drop_events
     GROUP BY slug, campaign, event_type
     ORDER BY slug ASC, campaign ASC`
  ).all();

  return Response.json({
    ok: true,
    persisted: true,
    campaigns: summarizeEvents(result.results || [])
  });
}
