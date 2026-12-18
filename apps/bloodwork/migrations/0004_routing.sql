-- How a quote's lab was chosen (src/quotes.ts `LAB_CHOICES`: requested, slot, kept, cheapest_with_nearby_time or
-- cheapest), and the labs it couldn't be offered at and why: `[{ lab, reason: "missing_tests" | "unpriced", tests }]`.
ALTER TABLE quotes ADD COLUMN lab_choice TEXT NOT NULL DEFAULT 'cheapest';

ALTER TABLE quotes ADD COLUMN not_offered TEXT NOT NULL DEFAULT '[]';
