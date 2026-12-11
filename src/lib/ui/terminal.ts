/**
 * Terminal primitives shared by the run output: colours, icons, aligned status lines and durations.
 *
 * @module
 */

import { styleText } from 'node:util';

/** Status icons, coloured when the terminal supports it. */
export const icons = {
  ok: () => paint('green', '✔'),
  fail: () => paint('red', '✖'),
  warn: () => paint('yellow', '⚠'),
  skip: () => paint('dim', '–'),
};

/**
 * Applies a `styleText` format to text written to stdout.
 * Plain text is returned when stdout is not a TTY or NO_COLOR is set.
 */
export function paint(format: Parameters<typeof styleText>[0], text: string) {
  return styleText(format, text, { stream: process.stdout });
}

/** Dims secondary text. */
export function dim(text: string) {
  return paint('dim', text);
}

/** Returns the first line of a possibly multi-line message, such as an error with its stack. */
export function firstLine(text: string) {
  return text.split('\n')[0];
}

/** Formats a status line: an icon, a label padded to a common width, then an optional detail. */
export function line(icon: string, label: string, detail = '', indent = 2) {
  return `${' '.repeat(indent)}${icon} ${label.padEnd(LABEL_WIDTH)} ${detail}`.trimEnd();
}

/** Prints a bold section heading preceded by a blank separator line. */
export function heading(text: string) {
  console.log(`\n${paint('bold', text)}`);
}

/** Formats milliseconds as `12.3s` below a minute and as `1m 05s` from a minute on. */
export function formatDuration(ms: number) {
  const seconds = ms / 1000;

  if (seconds < 60) {
    return `${seconds.toFixed(1)}s`;
  }

  const whole = Math.round(seconds);

  return `${Math.floor(whole / 60)}m ${String(whole % 60).padStart(2, '0')}s`;
}

const LABEL_WIDTH = 18;
