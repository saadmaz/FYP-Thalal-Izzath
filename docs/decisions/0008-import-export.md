# 0008: Spreadsheet import and export

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

The group's records start in spreadsheets, and the prototype's Excel import matched rows on the exact item name (defect #10) and used its own stock thresholds (defect #8). Phase 9 asks for CSV/XLSX import with a dry-run preview and a commit, matching by code or barcode. The acceptance test: exporting and re-importing changes nothing.

## Decisions

1. **Three sheets, one row shape each:**
   - **Assets:** match on the equipment code.
   - **Stock:** one row per item and location; match on SKU, or on barcode when the SKU is blank.
   - **People:** match on the `id` the export writes. People have no code, and names are ambiguous. A blank id adds a person.

   Columns are fixed in `@fyp/shared` (`TRANSFER_COLUMNS`). Codes are business, asset-type and location codes, written as `SITE:path` for locations, never names.

2. **Import is two calls with the same file.**
   - A dry run returns every row as create, update, unchanged or error, with field-by-field changes.
   - The commit plans again inside one transaction, against the data as it is then, and applies only if no row has an error. A half-applied sheet can't happen, and a change made between preview and commit is not overwritten blindly.
3. **Blank means different things.**
   - A missing column leaves that field alone, so a two-column sheet (`sku`, `qty`) is a stock count.
   - A blank cell in a present column clears an optional field.
   - Tag and card lists are the exception: a blank cell leaves them alone, and a list (`;`-separated) sets the exact active set. Removed ones are retired, not deleted.
4. **Imported changes go through the normal paths.**
   - A new asset gets a registration event and a state, like the seed's.
   - Stock quantities are recorded as `STOCK_ADJUST` counts through the same stock service the web uses, with source `IMPORT` and the importing user as actor.
   - They appear in the audit log, raise or clear alerts on the next scan, and use the one stock-status rule (ADR 0004).
5. **UIDs keep their guarantees.** A tag UID can't be another asset's tag or a staff card, and the reverse holds for cards, including clashes between rows of the same file.
6. **Formats:**
   - CSV is parsed by a small RFC 4180 reader written here. It is exported with a UTF-8 BOM so Excel shows Sinhala and Tamil names.
   - Cells beginning `=`, `+`, `-` or `@` are written with a leading apostrophe (CSV formula injection), which import strips again.
   - XLSX uses `exceljs` (MIT, no native code). Numbers stay numbers, and only the first sheet is read.
   - Up to 5,000 rows and 20 MB per import.
7. **Who may import:** owners and managers for assets and stock (`data.import`); only the owner for people (`admin`), matching Admin. Every signed-in user may export, since they can already see the same data on screen.

## Consequences

- The round trip is tested for every sheet in both formats: no creates, updates or events.
- Exporting people includes their ids, which a user must not edit. A wrong id is reported, not applied.
- CSV opened directly in Excel can lose leading zeros of UIDs; the page recommends XLSX for editing.
