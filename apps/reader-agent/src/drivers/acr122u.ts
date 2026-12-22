/**
 * ACR122U reader-side feedback, from the ACS "ACR122U Application Programming Interface" v2.04:
 * §6.2 Bi-color LED and Buzzer Control (FF 00 40 P2 04 T1 T2 Rep Link) and
 * §6.6 Set Buzzer Output during Card Detection (FF 00 52 P2 00).
 * Both are pseudo-APDUs the reader handles itself; they are sent while the card is still on it.
 */

/** P2 bits (manual §6.2): final states, state masks, initial blink states, blink masks. */
const RED_BLINK_START = 1 << 4;
const GREEN_BLINK_START = 1 << 5;
const RED_BLINK = 1 << 6;
const GREEN_BLINK = 1 << 7;

/** Byte 3, "Link to Buzzer": 00 never, 01 during T1, 02 during T2, 03 during both. */
const BUZZ_DURING_T1 = 0x01;

export type FeedbackTone = 'ok' | 'info' | 'error';

export interface LedPattern {
  /** LED state control byte. */
  p2: number;
  /** On time per blink, in units of 100 ms. */
  t1: number;
  /** Off time per blink, in units of 100 ms. */
  t2: number;
  repetitions: number;
  buzzer: number;
}

/**
 * Green blink with one short beep: recorded. A single green blink, silent: information only.
 * Two long red blinks with beeps: refused or not recognised. Blinking only, with the state masks
 * off, so the LEDs return to the reader's own idle state afterwards.
 */
export const PATTERNS: Record<FeedbackTone, LedPattern> = {
  ok: { p2: GREEN_BLINK | GREEN_BLINK_START, t1: 2, t2: 1, repetitions: 1, buzzer: BUZZ_DURING_T1 },
  info: { p2: GREEN_BLINK | GREEN_BLINK_START, t1: 1, t2: 1, repetitions: 1, buzzer: 0x00 },
  error: { p2: RED_BLINK | RED_BLINK_START, t1: 3, t2: 2, repetitions: 2, buzzer: BUZZ_DURING_T1 },
};

export function ledCommand(p: LedPattern): Buffer {
  return Buffer.from([0xff, 0x00, 0x40, p.p2, 0x04, p.t1, p.t2, p.repetitions, p.buzzer]);
}

/** Turns off the reader's own beep on every card, so the beep then means "recorded". */
export const SILENCE_DETECTION_BEEP = Buffer.from([0xff, 0x00, 0x52, 0x00, 0x00]);

/** Success is SW1 = 90h (SW2 carries the LED state for §6.2, 00h for §6.6). */
export const isSuccess = (response: Buffer) =>
  response.length >= 2 && response[response.length - 2] === 0x90;
