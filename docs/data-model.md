# Data model

The source of truth is [`packages/db/prisma/schema.prisma`](../packages/db/prisma/schema.prisma). The extra integrity rules are in the migrations under `packages/db/prisma/migrations/`. This page explains the shape of the model and the reasons behind it.

## Core idea

Each asset has three independent facts, stored in three separate fields:

| Question                      | Field                                                     | Changes       |
| ----------------------------- | --------------------------------------------------------- | ------------- |
| Who **owns** it?              | `Asset.ownerBusinessId`                                   | Rarely        |
| Who **has** it, and for whom? | `AssetState.holderPersonId`, `AssetState.usingBusinessId` | On every tap  |
| Where **is** it?              | `AssetState.siteId`, `AssetState.locationId`              | On every move |

Keeping these apart is what lets one group share equipment across ventures (research question RQ1). In the seed, the nano polisher `STTPSNPO001` is owned by POLISH STATION, held by an outlet specialist working for STOPWASH, and located at the Katubedda outlet.

## Custody log, and state derived from it

```
CustodyEvent (append-only)  ──projects to──▶  AssetState (one row per asset)
                            ──projects to──▶  StockLevel (one row per stock item × location)
```

- `custody_events` accepts only INSERT. A trigger rejects UPDATE and DELETE. A mistake is fixed by recording a new, correcting event.
- `asset_states.lastEventId` points to the event that produced the current state. It is written in the same transaction as that event.
- Stock levels always equal received − issued ± adjusted for that location. The seed tests check this.
- `idempotencyKey` is unique, so a reader that retries a tap cannot record it twice.

## Entities

```mermaid
erDiagram
  Organisation ||--o{ Business : has
  Organisation ||--o{ Site : has
  Organisation ||--o{ Person : employs
  Site ||--o{ StorageLocation : "rack / shelf / bay"
  StorageLocation ||--o{ StorageLocation : contains
  Site ||--o{ Reader : "tap point"
  Person ||--o{ Credential : "NFC card"
  Business ||--o{ Asset : owns
  AssetType ||--o{ Asset : classifies
  Asset ||--|| AssetState : "current state"
  Asset ||--o{ Tag : "NFC tag / QR"
  Asset ||--o{ CustodyEvent : history
  StockItem ||--o{ StockLevel : "qty per location"
  StockItem ||--o{ CustodyEvent : movements
  Kit ||--o{ KitLine : holds
  AssetType ||--o{ MaintenancePlan : "default plan"
  Asset ||--o{ MaintenanceRecord : serviced
  Asset ||--o{ FaultReport : faults
  Organisation ||--o{ Alert : raises
```

| Entity              | Purpose                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------- |
| `Organisation`      | The group (tenant). Every row belongs to one.                                            |
| `Business`          | A brand or venture inside the group.                                                     |
| `Site`              | Hub, outlet, vehicle or client site. `operatingBusinessId` is null for shared sites.     |
| `StorageLocation`   | Rack → shelf → bay tree. `path` (e.g. `R1/S06/A2`) is unique per site.                   |
| `Person`            | Staff member. Their `homeBusiness` may differ from the business they're working for.     |
| `Credential`        | NFC staff card UID. Cards are retired, never deleted.                                    |
| `Reader`            | A tap point (USB rack reader or phone). It has an API key hash and a last-seen time.     |
| `AssetType`         | Three-letter code (`WPM`, `HRE`…) used in equipment codes `STTPS<TYPE><NNN>`.            |
| `Asset`             | A serialised piece of equipment.                                                         |
| `AssetState`        | Current status, holder, using business, site/location, kit and due-back time.            |
| `Tag`               | NFC UID or QR payload attached to an asset.                                              |
| `StockItem`         | A consumable counted in whole units. `ownerBusinessId` null means shared by the group.   |
| `StockLevel`        | Quantity of a stock item at one storage location.                                        |
| `Kit` / `KitLine`   | A crate of items checked out together. Each line holds one asset or a quantity of stock. |
| `CustodyEvent`      | The append-only log.                                                                     |
| `MaintenancePlan`   | Service interval for an asset type (default) or one asset (override).                    |
| `MaintenanceRecord` | A scheduled, done or skipped service.                                                    |
| `FaultReport`       | A reported fault and its resolution.                                                     |
| `Alert`             | Raised by the worker. `dedupeKey` (unique per organisation) prevents duplicates.         |
| `Supplier`          | Vendor contacts (carried over from the prototype).                                       |

## Rules enforced by the database

| Rule                                                       | Where                                           |
| ---------------------------------------------------------- | ----------------------------------------------- |
| Custody events cannot be updated or deleted                | trigger `custody_events_append_only`            |
| An event is about an asset **or** a stock item, never both | check `custody_events_single_subject`           |
| Stock issue/receive needs qty > 0; adjust needs qty ≠ 0    | check `custody_events_stock_qty`                |
| An asset in use always has a holder                        | check `asset_states_in_use_has_holder`          |
| Stock never goes negative                                  | check `stock_levels_qty_non_negative`           |
| A kit line holds exactly one thing, with qty > 0           | check `kit_lines_single_item`                   |
| A maintenance plan has one target and an interval          | checks `maintenance_plans_target` / `_interval` |
| A repeated tap is recorded once                            | unique `custody_events.idempotencyKey`          |
| An asset is in at most one kit                             | unique `kit_lines.assetId`                      |

Valid status transitions (for example, no check-out while an asset is in use) are enforced in the application by the custody state machine, which arrives in Phase 2.

## Seed scenario

Run `pnpm db:seed` to load the reference scenario. The seed **empties every application table first**. It contains:

- 3 businesses, 5 sites (central hub, Katubedda outlet, two vans, a detailing bay), 1 rack with 6 shelves and 20 bays.
- 6 fictional staff, each with an NFC card.
- 7 assets: 4 in store, 2 checked out (one already overdue), and 1 lent across ventures.
- 13 consumables, 4 of them at or below their reorder level.
- Maintenance plans per asset type, with last-service dates that leave one asset due soon and one overdue.

Every asset state and stock level is built from custody events, so the seed follows the same rules as the running system.

Card UIDs start with `04C0` and tag UIDs start with `04A0`. Both are fake 7-byte NFC UIDs.
