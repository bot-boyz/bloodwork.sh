-- Junction's order transaction for the order (src/orderSteps.ts): the id that groups it with any order Junction makes
-- from it (a redraw), and the one a lab result Junction couldn't match to an order is traced back by.
ALTER TABLE orders ADD COLUMN junction_order_transaction_id TEXT;
-- When we asked Junction to cancel the order (cancel_order, or a failed run's compensation), so its webhook saying the
-- order is cancelled isn't taken for the lab or Junction cancelling it (src/webhooks.ts).
ALTER TABLE orders ADD COLUMN junction_cancel_requested_at TEXT;
