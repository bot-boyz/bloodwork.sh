-- Referrals, "Share the blood" (src/referrals.ts): a patient's code earns them credit off their own tests when someone
-- they referred orders, and the referred patient gets 3% off their first order. Everyone is keyed by `email_hash`,
-- HMAC(REFERRAL_SECRET, the normalized email), so attribution and credit outlive retention's deletion of contact
-- details. The credit itself is the Stripe Customer's balance; these tables hold the graph, the earnings and the
-- signals that catch a self-referral.

-- Whoever has a referral code (one per email), and the Stripe Customer holding their credit. The code works once the
-- email is confirmed (`confirmed_at`: a consented quote's verified email, or the emailed link clicked) and until it's
-- disabled. `frozen_at`: a dispute or early fraud warning on one of their referees' payments holds their new earnings
-- for staff. `last_activity_at`: their last earn or spend; credit expires 12 months after it.
CREATE TABLE referral_customers (
  email_hash TEXT PRIMARY KEY,
  stripe_customer_id TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  display_name TEXT,
  confirmed_at TEXT,
  code_disabled_at TEXT,
  frozen_at TEXT,
  notified_at TEXT NOT NULL,
  last_activity_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- One referred patient (first touch, for good): bound at consent to the code's owner, or rejected (a self-referral);
-- `frozen` while a dispute on their payment is reviewed. Earnings run 12 months from their first paid order.
CREATE TABLE referrals (
  referee_hash TEXT PRIMARY KEY,
  referrer_hash TEXT NOT NULL,
  code TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT,
  first_order_at TEXT,
  window_ends_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX referrals_by_referrer ON referrals (referrer_hash, created_at);

-- What a referee's order earned its referrer, once its final results are in: credited to the Stripe balance, held for
-- staff (velocity, a frozen referrer), capped (the year's $1,999), clawed back (a dispute) or void (a self-referral
-- found late).
CREATE TABLE referral_earnings (
  quote_id TEXT PRIMARY KEY,
  referrer_hash TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL,
  stripe_txn_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX referral_earnings_by_referrer ON referral_earnings (referrer_hash, created_at);

-- Who each email is, as HMACs: phone, date of birth with last name, address line 1 with ZIP, card fingerprint, wallet
-- payer. A referee sharing one with their referrer is a self-referral.
CREATE TABLE referral_signals (
  email_hash TEXT NOT NULL,
  kind TEXT NOT NULL,
  value_hash TEXT NOT NULL,
  PRIMARY KEY (email_hash, kind, value_hash)
);

CREATE INDEX referral_signals_by_value ON referral_signals (kind, value_hash);

-- On each quote: its patient's email hash; the referral code it carries and whether it applied (pending_consent |
-- applied | not_applied, and why not); whether the referee's 3% first-order discount applies (1/0); and the referral
-- credit it spends, fixed at consent or revision, with the credit available then.
ALTER TABLE quotes ADD COLUMN email_hash TEXT;

ALTER TABLE quotes ADD COLUMN referral_code TEXT;

ALTER TABLE quotes ADD COLUMN referral_status TEXT;

ALTER TABLE quotes ADD COLUMN referral_reason TEXT;

ALTER TABLE quotes ADD COLUMN referral_discount INTEGER NOT NULL DEFAULT 0;

ALTER TABLE quotes ADD COLUMN credit_cents INTEGER NOT NULL DEFAULT 0;

ALTER TABLE quotes ADD COLUMN credit_available_cents INTEGER NOT NULL DEFAULT 0;

CREATE INDEX quotes_by_email_hash ON quotes (email_hash);
