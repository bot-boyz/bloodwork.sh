-- Each order's result tracking (src/tracking.ts), as JSON: Junction's turnaround days for the order's tests, when the
-- sample was collected, the dates results are expected by (and the first one, to tell a revision), which tests have
-- results, every change of the dates, and when a late result was announced. Null until Junction makes the requisition.
ALTER TABLE orders ADD COLUMN tracking TEXT;
