-- Orders (src/orderStore.ts): a paid quote. The row is written by the first payment to settle for the quote (the
-- primary key makes that claim atomic); the order workflow (src/orderWorkflowLive.ts) fills in Junction's ids and the
-- appointment as it goes. The payment columns stay as they were when a payment is refunded.
CREATE TABLE orders (
  quote_id TEXT PRIMARY KEY,
  -- paid (the workflow is placing it) | ordered (Junction has it; waiting for the requisition) | booked | cancelled |
  -- failed (it couldn't be placed; the payment was refunded or raised as an incident).
  status TEXT NOT NULL,
  junction_user_id TEXT,
  junction_order_id TEXT,
  -- `{ id, external_id, start, timezone, site_code, site_name, address, changed }` once booked: `external_id` is the
  -- code the patient gives at the center; `changed` says the quote's time wasn't open and another was booked.
  appointment TEXT,
  -- How it was paid: mpp | x402 | card; the transaction hash or Stripe PaymentIntent; the amount in cents; the payer
  -- (a wallet address, or the card payer's email).
  payment_rail TEXT NOT NULL,
  payment_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  payer TEXT,
  -- A card refund: Stripe's refund id and when. Wallet payments are refunded by hand (an incident).
  refund_id TEXT,
  refunded_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Things a person has to deal with: a wallet payment to send back by hand, an order that couldn't be placed.
CREATE TABLE incidents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE INDEX incidents_open ON incidents (resolved_at, created_at);
