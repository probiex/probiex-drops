-- Persistent funnel analytics schema for Cloudflare D1
CREATE TABLE IF NOT EXISTS drop_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  slug TEXT NOT NULL,
  campaign TEXT DEFAULT 'direct',
  x_post_url TEXT,
  x_post_id TEXT,
  x_post_handle TEXT,
  referrer TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_drop_events_slug_event
  ON drop_events (slug, event_type);

CREATE INDEX IF NOT EXISTS idx_drop_events_campaign
  ON drop_events (campaign, slug);

CREATE INDEX IF NOT EXISTS idx_drop_events_created
  ON drop_events (created_at);
