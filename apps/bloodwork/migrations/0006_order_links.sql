-- The orders page's link requests (src/ordersPage.ts), counted per hour to rate-limit them: `key` is `email:<email
-- hash>` or `ip:<HMAC of the address>`, never the email or the address. Rows older than a day are deleted as requests
-- come in.
CREATE TABLE order_link_requests (
  key TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  count INTEGER NOT NULL
);
