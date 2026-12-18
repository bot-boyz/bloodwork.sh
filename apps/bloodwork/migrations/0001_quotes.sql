-- Quotes (src/quotes.ts): a draft order the agent and the patient edit together. `id` is "q_" + 128 random bits, the
-- only thing that names a quote, so whoever holds it may view and edit it; consent needs the emailed link as well.
-- Money is integer cents. JSON columns hold what src/quotes.ts decodes them as.
CREATE TABLE quotes (
  id TEXT PRIMARY KEY,
  -- The patient: names, date of birth (YYYY-MM-DD), Junction's `gender` (female | male), email, phone (E.164).
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  dob TEXT NOT NULL,
  sex TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  -- `{ line1, line2?, city, state, zip }`, or NULL until the patient gives it on the consent form.
  address TEXT,
  -- Where slots are searched: the address's ZIP, or the one the agent gave; and the radius in miles.
  zip TEXT NOT NULL,
  radius_miles INTEGER NOT NULL,
  -- The state the estimates are for: the address's, else the nearest patient service center's.
  priced_state TEXT NOT NULL,
  -- `[{ name, quest?: { code, id, name }, labcorp?: { code, id, name } }]`: each requested test, per lab.
  markers TEXT NOT NULL,
  -- Per offered lab: `{ [lab]: { estimate_cents, card_cents, wallet_cents, nearby_slot } }`.
  labs TEXT NOT NULL,
  -- The chosen lab and its prices (copied from `labs`).
  lab TEXT NOT NULL,
  estimate_cents INTEGER NOT NULL,
  card_cents INTEGER NOT NULL,
  wallet_cents INTEGER NOT NULL,
  -- `{ lab, site_code, site_name, address, booking_key, start, timezone }`, or NULL until one is picked. A preference:
  -- Junction holds nothing, so the order rechecks it.
  slot TEXT,
  -- Consent: when the emailed link was first opened, when consent was given, each consent's time
  -- (`{ "hipaa-authorization": iso, "terms-of-use": iso, "telehealth-informed-consent": iso }`), and whether the
  -- patient's agent may read results (1/0).
  email_verified_at TEXT,
  consented_at TEXT,
  consents TEXT,
  results_opt_in INTEGER,
  -- ISO timestamps. A quote holds 24 hours from its last price.
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX quotes_by_expiry ON quotes (expires_at);

-- Each quote's events, append-only, in order (`seq` from 1): `quote.updated` after every change (its `data` the quote
-- as get_order shows it) and `consent.given`. MCP events (events/poll) are read from here.
CREATE TABLE quote_events (
  quote_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  type TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (quote_id, seq)
);
