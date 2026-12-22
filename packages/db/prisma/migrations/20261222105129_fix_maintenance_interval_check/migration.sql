-- The original check passed when both intervals were NULL (NULL OR NULL is not false).
ALTER TABLE "maintenance_plans" DROP CONSTRAINT "maintenance_plans_interval";
ALTER TABLE "maintenance_plans"
  ADD CONSTRAINT "maintenance_plans_interval"
  CHECK (COALESCE("intervalDays", 0) > 0 OR COALESCE("intervalUses", 0) > 0);
