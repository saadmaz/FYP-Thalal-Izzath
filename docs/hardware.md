# NFC hardware: setup, enrolment and demo

This guide covers the real-hardware path (Phase 8). The keyboard simulator (`pnpm reader:sim`) runs everything else without a reader.

## What to buy

| Item                                    | Use                                                         | Notes                                                                                              |
| --------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| ACS **ACR122U** USB reader              | The rack reader at Central Storage, one per fixed tap point | PC/SC, works on Windows, Linux and a Raspberry Pi                                                  |
| **NTAG213** or **NTAG215** stickers     | Asset tags on plastic, rubber or painted bodies             | The UID is all we read. Nothing is written to the tag                                              |
| **On-metal** (ferrite-backed) NTAG tags | Asset tags on metal bodies (pumps, pressure washers)        | A normal sticker on bare metal often won't read. Test one before ordering in bulk                  |
| Staff cards                             | One per person                                              | MIFARE Classic, DESFire or NTAG cards all work: the agent asks for the UID, whatever the card type |
| Android phone with NFC (optional)       | Phone tapping at the outlet and in the vans                 | Chrome only. iOS Safari has no Web NFC                                                             |

Record the real costs (per tag, per reader point) for the evaluation's cost measure (HANDOFF §11, RQ2).

## Reader machine setup

The reader agent runs next to the reader: an old laptop or a Raspberry Pi at the rack. It needs Node.js 24 or later and network access to the API.

1. **PC/SC service**
   - Windows: built in (the "Smart Card" service). Plug in the reader and it installs.
   - Debian, Ubuntu or Raspberry Pi OS: `sudo apt install pcscd libpcsclite-dev`. Then stop the kernel NFC driver, which otherwise grabs the ACR122U: `echo "blacklist pn533_usb" | sudo tee /etc/modprobe.d/blacklist-pn533.conf`, then reboot.
2. **The `nfc-pcsc` package.** It is native (it compiles against PC/SC), so it is installed only on the reader machine, not in CI:
   ```bash
   pnpm --filter @fyp/reader-agent add nfc-pcsc
   ```
   The build needs a C++ toolchain: `build-essential` and `python3` on Linux, or the Visual Studio Build Tools on Windows. `nfc-pcsc` has not been released since 2022. If it fails to build on the newest Node, run the agent on the current Node LTS.
3. **Configuration** in `.env` on that machine:
   - `API_URL`: the API's address.
   - `READER_API_KEY`: from **Admin → Readers → Add reader**. The key is shown once.

## Enrolling tags and cards

1. Run `pnpm reader:enrol` and tap each new sticker or card. The agent prints `UID 04A23B1C5D8000` and sends nothing.
2. Stick the tag where it is easy to tap and won't be scraped. Under a handle is better than on the base.
3. Attach the UID:
   - **Asset tag:** open the asset in the web app and type it under **NFC tags → Attach**. On an Android phone, use **Scan with phone** instead of typing.
   - **Staff card:** **Admin → People & cards → Add card**.
4. Check it: `pnpm reader:usb`, then tap the tag on its own. The agent answers `[INFO] STTPS… in store`.

A UID can only be one thing. The API refuses a tag UID that is already a staff card or another asset's tag. Retire a lost tag or card from the same screens, and readers stop recognising it at once.

## Running the rack reader

```bash
pnpm reader:usb
```

Tap a staff card, then the tags of what you take or return, within 30 seconds of the last tap (`READER_SESSION_SECONDS`). Reads of the same UID within 1.5 seconds count once (`READER_DEBOUNCE_MS`). The result also prints in colour in the agent's terminal and appears on any open dashboard.

On an ACR122U, the reader shows the result itself (`READER_FEEDBACK=auto`, the default):

| Reader shows                      | Meaning                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------- |
| one green blink with a short beep | recorded: card accepted, or tag checked out, in or handed over                  |
| one green blink, silent           | information only, e.g. a tag tapped without a card, or a UID read in enrol mode |
| two long red blinks with beeps    | refused, unknown card or tag, failed read or network error                      |

The agent turns off the reader's own beep on every card when it connects, so a beep always means something. The first card after plugging in still gives the old beep. Set `READER_FEEDBACK=none` to keep the reader's default behaviour. The commands come from the ACS ACR122U API manual v2.04: LED and buzzer control (§6.2) and buzzer on card detection (§6.6).

## Phone tapping (Web NFC)

Open **Tap** in the web app on an Android phone in Chrome. Choose the site you are at, press **Start scanning** and hold a tag to the back of the phone. The tap is recorded as the signed-in person tapping their own card at that site, so the login must be linked to a person.

Web NFC works only on a secure origin: HTTPS, or `localhost`. For development, connect the phone by USB and forward the dev server so the phone sees it as `localhost`:

```bash
adb reverse tcp:5173 tcp:5173   # then open http://localhost:5173 on the phone
```

In production, serve the web app over HTTPS.

## Live demo script (Phase 8 acceptance)

1. Enrol at least 20 real tags across the three businesses, including some on-metal tags on metal bodies, plus a card for each demo person.
2. Show the dashboard on a laptop or projector.
3. At the rack: tap Amal's card, then the pressure washer. The rack view and "who has what" update within 2 seconds.
4. On the phone at the "outlet": Tharindu returns it with a tap. It shows as checked in at the outlet site.
5. Tap an unregistered sticker: the agent reports it is unknown. Enrol it on the spot from the asset page, then tap again.
6. Optional: log each tap's agent time and the dashboard receipt time for the latency measure (RQ2), and count first-tap successes for the read-rate measure.
