/**
 * Shared setup for the terminal output tests: a plain non-TTY stdout, captured console lines and result fixtures.
 *
 * @module
 */

import { afterEach, beforeEach, vi } from 'vitest';

/** The ANSI escape character, for asserting whether output is coloured. */
export const ESCAPE = String.fromCharCode(27);

/**
 * Makes every test in the calling file start off a TTY with colour settings cleared, and restores
 * stdout, the environment and all mocks afterwards.
 */
export function useTerminal() {
  const saved: { isTTY: boolean | undefined; force?: string; no?: string } = {
    isTTY: undefined,
  };

  beforeEach(() => {
    saved.isTTY = process.stdout.isTTY;
    saved.force = process.env.FORCE_COLOR;
    saved.no = process.env.NO_COLOR;
    setTTY(false);
    delete process.env.FORCE_COLOR;
    delete process.env.NO_COLOR;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.stdout.isTTY = saved.isTTY as boolean;
    _restoreEnv('FORCE_COLOR', saved.force);
    _restoreEnv('NO_COLOR', saved.no);
  });
}

/** Sets whether stdout is a TTY; `useTerminal` restores the original value after the test. */
export function setTTY(value: boolean) {
  process.stdout.isTTY = value;
}

/** Captures everything passed to `console.log`, one entry per call. */
export function capture() {
  const lines: string[] = [];

  vi.spyOn(console, 'log').mockImplementation((line) => {
    lines.push(String(line));
  });

  return lines;
}

/** Builds one judge verdict for requirement `id` with no evidence. */
export function verdict(
  id: string,
  state: 'pass' | 'fail' | 'ungradable',
): any {
  return { id, status: state, evidence: [] };
}

/** Builds a case named `one`; `judge` overrides judge fields, other extras override case fields. */
export function caseResult(
  execution: string,
  checks: string,
  verdicts: any[],
  { judge, ...extra }: any = {},
): any {
  return {
    case: 'one',
    execution: { status: execution, calls: [] },
    checks: { status: checks, failures: [] },
    judge: { status: 'ok', ...judge, verdicts },
    ...extra,
  };
}

/** Builds a calibration result for control `id` of case `one`. */
export function control(
  id: string,
  status: string,
  judge: any,
  expected: any,
): any {
  return { id, case: 'one', expected, judge, status };
}

function _restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}
