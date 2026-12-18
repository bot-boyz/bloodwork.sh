-- Referrals ("Share the blood") are gone: their tables, and the columns each quote kept for its code, discount and
-- credit. `email_hash` stays, which the orders page finds a patient's quotes by (src/emailHash.ts).
DROP TABLE referral_customers;

DROP TABLE referrals;

DROP TABLE referral_earnings;

DROP TABLE referral_signals;

ALTER TABLE quotes DROP COLUMN referral_code;

ALTER TABLE quotes DROP COLUMN referral_status;

ALTER TABLE quotes DROP COLUMN referral_reason;

ALTER TABLE quotes DROP COLUMN referral_discount;

ALTER TABLE quotes DROP COLUMN credit_cents;

ALTER TABLE quotes DROP COLUMN credit_available_cents;
