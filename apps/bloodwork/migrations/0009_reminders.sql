-- The hourly cron's one-off emails (src/reminders.ts), each claimed by setting its column, so it's sent once:
-- the reminder within a day of the draw, and the nudge a few hours before a quote nobody consented to expires.
ALTER TABLE orders ADD COLUMN reminder_sent_at TEXT;
ALTER TABLE quotes ADD COLUMN expiry_nudged_at TEXT;
