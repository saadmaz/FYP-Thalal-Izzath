-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('AVAILABLE', 'IN_USE', 'FAULTY', 'IN_REPAIR', 'RETIRED');

-- CreateEnum
CREATE TYPE "CustodyEventType" AS ENUM ('CHECK_OUT', 'CHECK_IN', 'TRANSFER', 'LEND', 'RETURN_LEND', 'MOVE_LOCATION', 'KIT_OUT', 'KIT_IN', 'STOCK_ISSUE', 'STOCK_RECEIVE', 'STOCK_ADJUST', 'FAULT_REPORTED', 'SENT_FOR_REPAIR', 'REPAIRED', 'RETIRED');

-- CreateEnum
CREATE TYPE "EventSource" AS ENUM ('NFC_READER', 'WEB', 'MOBILE_WEB_NFC', 'IMPORT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "SiteType" AS ENUM ('HUB', 'OUTLET', 'VEHICLE', 'CLIENT_SITE');

-- CreateEnum
CREATE TYPE "StorageKind" AS ENUM ('RACK', 'SHELF', 'BAY');

-- CreateEnum
CREATE TYPE "TagKind" AS ENUM ('NFC', 'QR');

-- CreateEnum
CREATE TYPE "KitState" AS ENUM ('READY', 'OUT');

-- CreateEnum
CREATE TYPE "MaintenanceStatus" AS ENUM ('SCHEDULED', 'DONE', 'SKIPPED');

-- CreateEnum
CREATE TYPE "AlertType" AS ENUM ('OVERDUE_RETURN', 'MAINTENANCE_DUE', 'MAINTENANCE_OVERDUE', 'LOW_STOCK', 'FAULT_OPEN', 'READER_OFFLINE');

-- CreateEnum
CREATE TYPE "AlertSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

-- CreateTable
CREATE TABLE "organisations" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organisations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "businesses" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "colour" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "businesses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sites" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "SiteType" NOT NULL,
    "address" TEXT,
    "operatingBusinessId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "storage_locations" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "parentId" UUID,
    "kind" "StorageKind" NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "path" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "storage_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "people" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "displayName" TEXT NOT NULL,
    "jobTitle" TEXT,
    "homeBusinessId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "people_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credentials" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "personId" UUID NOT NULL,
    "uid" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retiredAt" TIMESTAMP(3),

    CONSTRAINT "credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "readers" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "locationId" UUID,
    "name" TEXT NOT NULL,
    "apiKeyHash" TEXT,
    "lastSeenAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "readers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_types" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "asset_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "equipmentCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "serialNumber" TEXT,
    "colour" TEXT,
    "assetTypeId" UUID NOT NULL,
    "ownerBusinessId" UUID NOT NULL,
    "homeLocationId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_states" (
    "assetId" UUID NOT NULL,
    "status" "AssetStatus" NOT NULL DEFAULT 'AVAILABLE',
    "holderPersonId" UUID,
    "usingBusinessId" UUID,
    "siteId" UUID,
    "locationId" UUID,
    "kitId" UUID,
    "dueBackAt" TIMESTAMP(3),
    "lastEventId" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "asset_states_pkey" PRIMARY KEY ("assetId")
);

-- CreateTable
CREATE TABLE "tags" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "kind" "TagKind" NOT NULL DEFAULT 'NFC',
    "uid" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retiredAt" TIMESTAMP(3),

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_items" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "unit" TEXT NOT NULL,
    "ownerBusinessId" UUID,
    "reorderLevel" INTEGER NOT NULL DEFAULT 0,
    "maxQty" INTEGER,
    "colour" TEXT,

    CONSTRAINT "stock_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_levels" (
    "stockItemId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "qty" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_levels_pkey" PRIMARY KEY ("stockItemId","locationId")
);

-- CreateTable
CREATE TABLE "kits" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "colour" TEXT,
    "leadPersonId" UUID,
    "forBusinessId" UUID,
    "state" "KitState" NOT NULL DEFAULT 'READY',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kit_lines" (
    "id" UUID NOT NULL,
    "kitId" UUID NOT NULL,
    "assetId" UUID,
    "stockItemId" UUID,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kit_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custody_events" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "type" "CustodyEventType" NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assetId" UUID,
    "stockItemId" UUID,
    "qty" INTEGER,
    "fromPersonId" UUID,
    "toPersonId" UUID,
    "fromSiteId" UUID,
    "toSiteId" UUID,
    "fromLocationId" UUID,
    "toLocationId" UUID,
    "forBusinessId" UUID,
    "kitId" UUID,
    "dueBackAt" TIMESTAMP(3),
    "note" TEXT,
    "source" "EventSource" NOT NULL,
    "readerId" UUID,
    "actorUserId" UUID,
    "idempotencyKey" TEXT,

    CONSTRAINT "custody_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_plans" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "assetTypeId" UUID,
    "assetId" UUID,
    "intervalDays" INTEGER,
    "intervalUses" INTEGER,
    "leadDays" INTEGER NOT NULL DEFAULT 7,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "maintenance_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_records" (
    "id" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "planId" UUID,
    "status" "MaintenanceStatus" NOT NULL,
    "dueAt" TIMESTAMP(3),
    "performedAt" TIMESTAMP(3),
    "performedById" UUID,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fault_reports" (
    "id" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "reportedById" UUID,
    "note" TEXT NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" UUID,
    "resolutionNote" TEXT,

    CONSTRAINT "fault_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "type" "AlertType" NOT NULL,
    "severity" "AlertSeverity" NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'OPEN',
    "dedupeKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "assetId" UUID,
    "stockItemId" UUID,
    "readerId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "acknowledgedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "contactPerson" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "category" TEXT,
    "address" TEXT,
    "notes" TEXT,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organisations_slug_key" ON "organisations"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "businesses_orgId_code_key" ON "businesses"("orgId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "sites_orgId_code_key" ON "sites"("orgId", "code");

-- CreateIndex
CREATE INDEX "storage_locations_parentId_idx" ON "storage_locations"("parentId");

-- CreateIndex
CREATE UNIQUE INDEX "storage_locations_siteId_path_key" ON "storage_locations"("siteId", "path");

-- CreateIndex
CREATE INDEX "people_orgId_idx" ON "people"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "credentials_orgId_uid_key" ON "credentials"("orgId", "uid");

-- CreateIndex
CREATE UNIQUE INDEX "asset_types_orgId_code_key" ON "asset_types"("orgId", "code");

-- CreateIndex
CREATE INDEX "assets_ownerBusinessId_idx" ON "assets"("ownerBusinessId");

-- CreateIndex
CREATE UNIQUE INDEX "assets_orgId_equipmentCode_key" ON "assets"("orgId", "equipmentCode");

-- CreateIndex
CREATE UNIQUE INDEX "asset_states_lastEventId_key" ON "asset_states"("lastEventId");

-- CreateIndex
CREATE INDEX "asset_states_status_idx" ON "asset_states"("status");

-- CreateIndex
CREATE INDEX "asset_states_holderPersonId_idx" ON "asset_states"("holderPersonId");

-- CreateIndex
CREATE UNIQUE INDEX "tags_orgId_uid_key" ON "tags"("orgId", "uid");

-- CreateIndex
CREATE UNIQUE INDEX "stock_items_orgId_sku_key" ON "stock_items"("orgId", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "kit_lines_assetId_key" ON "kit_lines"("assetId");

-- CreateIndex
CREATE INDEX "kit_lines_kitId_idx" ON "kit_lines"("kitId");

-- CreateIndex
CREATE UNIQUE INDEX "custody_events_idempotencyKey_key" ON "custody_events"("idempotencyKey");

-- CreateIndex
CREATE INDEX "custody_events_orgId_occurredAt_idx" ON "custody_events"("orgId", "occurredAt");

-- CreateIndex
CREATE INDEX "custody_events_assetId_occurredAt_idx" ON "custody_events"("assetId", "occurredAt");

-- CreateIndex
CREATE INDEX "custody_events_stockItemId_occurredAt_idx" ON "custody_events"("stockItemId", "occurredAt");

-- CreateIndex
CREATE INDEX "custody_events_toPersonId_idx" ON "custody_events"("toPersonId");

-- CreateIndex
CREATE INDEX "maintenance_records_assetId_performedAt_idx" ON "maintenance_records"("assetId", "performedAt");

-- CreateIndex
CREATE INDEX "fault_reports_assetId_idx" ON "fault_reports"("assetId");

-- CreateIndex
CREATE INDEX "alerts_orgId_status_idx" ON "alerts"("orgId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "alerts_orgId_dedupeKey_key" ON "alerts"("orgId", "dedupeKey");

-- AddForeignKey
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sites" ADD CONSTRAINT "sites_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sites" ADD CONSTRAINT "sites_operatingBusinessId_fkey" FOREIGN KEY ("operatingBusinessId") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "storage_locations" ADD CONSTRAINT "storage_locations_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "storage_locations" ADD CONSTRAINT "storage_locations_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "storage_locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_homeBusinessId_fkey" FOREIGN KEY ("homeBusinessId") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_personId_fkey" FOREIGN KEY ("personId") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "readers" ADD CONSTRAINT "readers_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "readers" ADD CONSTRAINT "readers_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "readers" ADD CONSTRAINT "readers_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "storage_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_types" ADD CONSTRAINT "asset_types_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_assetTypeId_fkey" FOREIGN KEY ("assetTypeId") REFERENCES "asset_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_ownerBusinessId_fkey" FOREIGN KEY ("ownerBusinessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_homeLocationId_fkey" FOREIGN KEY ("homeLocationId") REFERENCES "storage_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_states" ADD CONSTRAINT "asset_states_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_states" ADD CONSTRAINT "asset_states_holderPersonId_fkey" FOREIGN KEY ("holderPersonId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_states" ADD CONSTRAINT "asset_states_usingBusinessId_fkey" FOREIGN KEY ("usingBusinessId") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_states" ADD CONSTRAINT "asset_states_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_states" ADD CONSTRAINT "asset_states_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "storage_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_states" ADD CONSTRAINT "asset_states_kitId_fkey" FOREIGN KEY ("kitId") REFERENCES "kits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_states" ADD CONSTRAINT "asset_states_lastEventId_fkey" FOREIGN KEY ("lastEventId") REFERENCES "custody_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tags" ADD CONSTRAINT "tags_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tags" ADD CONSTRAINT "tags_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_ownerBusinessId_fkey" FOREIGN KEY ("ownerBusinessId") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "stock_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "storage_locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kits" ADD CONSTRAINT "kits_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kits" ADD CONSTRAINT "kits_leadPersonId_fkey" FOREIGN KEY ("leadPersonId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kits" ADD CONSTRAINT "kits_forBusinessId_fkey" FOREIGN KEY ("forBusinessId") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kit_lines" ADD CONSTRAINT "kit_lines_kitId_fkey" FOREIGN KEY ("kitId") REFERENCES "kits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kit_lines" ADD CONSTRAINT "kit_lines_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kit_lines" ADD CONSTRAINT "kit_lines_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "stock_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "stock_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_fromPersonId_fkey" FOREIGN KEY ("fromPersonId") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_toPersonId_fkey" FOREIGN KEY ("toPersonId") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_fromSiteId_fkey" FOREIGN KEY ("fromSiteId") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_toSiteId_fkey" FOREIGN KEY ("toSiteId") REFERENCES "sites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_fromLocationId_fkey" FOREIGN KEY ("fromLocationId") REFERENCES "storage_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_toLocationId_fkey" FOREIGN KEY ("toLocationId") REFERENCES "storage_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_forBusinessId_fkey" FOREIGN KEY ("forBusinessId") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_kitId_fkey" FOREIGN KEY ("kitId") REFERENCES "kits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custody_events" ADD CONSTRAINT "custody_events_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "readers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_assetTypeId_fkey" FOREIGN KEY ("assetTypeId") REFERENCES "asset_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_planId_fkey" FOREIGN KEY ("planId") REFERENCES "maintenance_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_records" ADD CONSTRAINT "maintenance_records_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fault_reports" ADD CONSTRAINT "fault_reports_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fault_reports" ADD CONSTRAINT "fault_reports_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fault_reports" ADD CONSTRAINT "fault_reports_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "stock_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "readers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────────────────────
-- custody_events is append-only (HANDOFF.md §6.2). Corrections are new events.
-- TRUNCATE is not blocked so that dev/test resets still work.
CREATE FUNCTION custody_events_reject_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'custody_events is append-only: % is not allowed', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER custody_events_append_only
  BEFORE UPDATE OR DELETE ON "custody_events"
  FOR EACH ROW EXECUTE FUNCTION custody_events_reject_change();

-- An event concerns an asset or a stock item, never both.
ALTER TABLE "custody_events"
  ADD CONSTRAINT "custody_events_single_subject"
  CHECK (NOT ("assetId" IS NOT NULL AND "stockItemId" IS NOT NULL));

-- Stock movements carry a positive quantity; adjustments may be any non-zero amount.
ALTER TABLE "custody_events"
  ADD CONSTRAINT "custody_events_stock_qty"
  CHECK (
    ("type" NOT IN ('STOCK_ISSUE', 'STOCK_RECEIVE') OR ("qty" IS NOT NULL AND "qty" > 0))
    AND ("type" <> 'STOCK_ADJUST' OR ("qty" IS NOT NULL AND "qty" <> 0))
  );

ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_qty_non_negative" CHECK ("qty" >= 0);

-- A kit line holds either one asset or a positive quantity of one stock item.
ALTER TABLE "kit_lines"
  ADD CONSTRAINT "kit_lines_single_item"
  CHECK (("assetId" IS NOT NULL) <> ("stockItemId" IS NOT NULL) AND "qty" > 0);

-- A maintenance plan targets an asset type or a single asset, and has an interval.
ALTER TABLE "maintenance_plans"
  ADD CONSTRAINT "maintenance_plans_target"
  CHECK (("assetTypeId" IS NOT NULL) <> ("assetId" IS NOT NULL)),
  ADD CONSTRAINT "maintenance_plans_interval"
  CHECK ("intervalDays" > 0 OR "intervalUses" > 0);

-- An asset in use always has a holder.
ALTER TABLE "asset_states"
  ADD CONSTRAINT "asset_states_in_use_has_holder"
  CHECK ("status" <> 'IN_USE' OR "holderPersonId" IS NOT NULL);
