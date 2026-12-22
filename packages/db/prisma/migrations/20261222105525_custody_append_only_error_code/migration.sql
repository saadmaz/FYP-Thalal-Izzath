-- Raise the generic raise_exception code (P0001) instead of restrict_violation (23001).
-- Prisma maps 23001 to "Foreign key constraint violated", which hid the real reason.
CREATE OR REPLACE FUNCTION custody_events_reject_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'custody_events is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;
