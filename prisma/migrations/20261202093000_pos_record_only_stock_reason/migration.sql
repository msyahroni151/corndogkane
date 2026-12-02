-- Distinguish intentionally untracked POS sales from stock processing failures.
ALTER TABLE "sale_lines" DROP CONSTRAINT "sale_line_values_check";
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_line_values_check" CHECK (quantity BETWEEN 1 AND 100 AND "unitPrice">0 AND total::bigint="unitPrice"::bigint*quantity AND (("stockApplied"=true AND "pendingReason" IS NULL) OR ("stockApplied"=false AND "pendingReason" IN ('NO_RECIPE','BACKDATED','NOT_TRACKED'))));
