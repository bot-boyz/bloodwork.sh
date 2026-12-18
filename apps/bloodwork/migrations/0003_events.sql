-- Results, MCP events and retention (src/webhooks.ts, src/events.ts, src/retention.ts).

-- When Junction's final results came in (src/webhooks.ts): the patient's contact details are deleted 90 days later.
-- The order's status also gains `drawn` (the sample was collected) and `resulted` (final results are in).
ALTER TABLE orders ADD COLUMN final_result_at TEXT;

CREATE INDEX orders_by_final_result ON orders (final_result_at);

-- When retention deleted the patient's contact details: names, date of birth, email, phone and ZIP are then '' and the
-- address NULL (the columns stay NOT NULL), and `quote.updated` events no longer carry `quote.patient`.
ALTER TABLE quotes ADD COLUMN contact_deleted_at TEXT;

-- Junction webhook deliveries already applied, by their `svix-id` (Svix retries a delivery under the same id).
CREATE TABLE junction_webhooks (
  svix_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  received_at TEXT NOT NULL
);

-- MCP Events webhook subscriptions (events/subscribe). `id` is "sub_" + a hash of the subscription key (the quote id,
-- which is the caller's principal, the URL, the event name and the arguments). `secret` is the client's whsec_ signing
-- secret. `last_seq` is the quote's event seq up to which deliveries are queued. `verified_at` is when the URL echoed
-- the verification challenge. `refresh_before` is the granted TTL (the client re-subscribes before it).
CREATE TABLE event_subscriptions (
  id TEXT PRIMARY KEY,
  quote_id TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  last_seq INTEGER NOT NULL,
  verified_at TEXT NOT NULL,
  refresh_before TEXT NOT NULL,
  last_delivery_at TEXT,
  last_error TEXT,
  failed_since TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX event_subscriptions_by_quote ON event_subscriptions (quote_id);

-- One event to deliver to one subscription: `webhook_id` is the Standard Webhooks message id, kept across retries.
-- Delivered (`delivered_at`), given up (`abandoned_at`, after 5 tries or a 410/413), or due at `next_attempt_at`.
CREATE TABLE event_deliveries (
  webhook_id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  next_attempt_at TEXT NOT NULL,
  delivered_at TEXT,
  abandoned_at TEXT,
  UNIQUE (subscription_id, seq)
);

CREATE INDEX event_deliveries_due ON event_deliveries (delivered_at, abandoned_at, next_attempt_at);
