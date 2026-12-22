# 0007: NFC hardware and phone tapping

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

Phase 8 replaces the simulator with a real USB reader (ACR122U with NTAG stickers, HANDOFF §7.2) and adds Web NFC tapping on Android phones. Its acceptance test is 20+ real tags registered and a live tap demo. ADR 0003 set up the driver interface and the stateless `/v1/scans` endpoint this builds on.

## Decisions

1. **Read the UID with the PC/SC Get Data command (`FF CA 00 00 00`), with `nfc-pcsc` auto-processing off.**
   - The command works for every card type on the ACR122U: NTAG stickers, MIFARE Classic and ISO 14443-4 cards such as DESFire.
   - With auto-processing on, `nfc-pcsc` fails on 14443-4 cards unless an application id is set. Staff cards are often of that type.
   - Nothing is written to the tags. The UID is the identity, so a blank sticker is ready to enrol.
2. **`nfc-pcsc` is loaded at run time and is not a declared dependency.**
   - It is native (compiled against PC/SC) and unmaintained since 2022. Declaring it would make every install and CI run compile it.
   - The driver declares the few methods it uses, takes the NFC object by injection, and is unit-tested with a fake reader.
   - If the package is missing, the agent explains how to install it (docs/hardware.md).
   - If it stops building on newer Node, the reader machine runs Node LTS, or the driver moves to `@pokusew/pcsclite` directly behind the same interface.
3. **Debounce in the agent:** a repeat read of the same UID within 1.5 s is one tap. A different UID always passes. Scans are handled one at a time, in order, so a card read before a tag is processed first.
4. **Enrol mode** (`pnpm reader:enrol`) prints UIDs and sends nothing. UIDs are attached in the web app:
   - asset tags on the asset page, which needs the new `tags.manage` permission (owners and managers);
   - cards in Admin.

   A UID is unique across tags and cards, so a reader never confuses a person with an asset. A retired tag found again on the same asset is reactivated rather than refused.

5. **A phone tap is the signed-in person's own card tap** (`POST /v1/taps/mobile`).
   - It goes through the same decision code as a reader tap (`decideTap`) at a site the user picks. It is recorded with source `MOBILE_WEB_NFC` and the user as actor.
   - It needs the same rights as tapping one's card at the rack, nothing more. So staff can take and return equipment by phone without the `custody.move` permission that web-form actions need.
   - Without a fixed reader there is no storage location: a check-in at the asset's home site goes back to its home bay, and elsewhere it records the site only.
6. **One UID spelling.** `normaliseUid` (shared) turns the Web NFC form `04:a2:3b:…` and the ACR122U form `04A23B…` into upper-case hex. Every schema that takes a UID uses `NfcUid`.

## Consequences

- The acceptance test needs the physical reader and tags. The code is covered by unit and API tests. The demo itself is a manual step, described in docs/hardware.md.
- Web NFC works only on Chrome for Android, on a secure origin. Dev uses `adb reverse` so the phone sees `localhost`; production needs HTTPS. The tap page falls back to a typed UID on other devices.
- **Feedback at the reader:** the ACR122U shows each result with its LED and buzzer. A green blink and short beep mean recorded; two red blinks mean refused. The agent sends the manual's LED and buzzer pseudo-APDU (§6.2) while the card is still on the reader, after turning off the reader's own beep on every card (§6.6). If the card has already been lifted, the feedback is skipped; the result still shows in the terminal and on the dashboard. Other PC/SC readers get no extra commands (`READER_FEEDBACK=auto`).
