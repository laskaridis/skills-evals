/**
 * Runs a suite's deterministic checks for one case and validates what they return.
 *
 * @module
 */

import type { CheckCase, CheckContext, CheckResult } from './checks.ts';
import { exactKeys, nonempty } from '../utils.ts';

/** Checks outcome; `error` is set when the check threw or returned an invalid result. */
export interface CheckOutcome {
  checks: CheckResult;
  error?: string;
}

/**
 * Calls `checkCase` with `context`. Never throws: a thrown error or a result that is
 * not `{ status: pass|fail, failures: string[] }` with a consistent status yields
 * checks with status 'error'.
 */
export async function runChecks(
  checkCase: CheckCase,
  context: CheckContext,
): Promise<CheckOutcome> {
  try {
    const value = await checkCase(context);

    if (!_isValidCheckResult(value)) {
      throw new Error(
        'checkCase must return { status: pass|fail, failures: string[] } with consistent status',
      );
    }

    return { checks: value };
  } catch (error: any) {
    return {
      checks: { status: 'error', failures: [error.stack ?? error.message] },
      error: `Validator error: ${error.message}`,
    };
  }
}

function _isValidCheckResult(value: unknown): value is CheckResult {
  return (
    exactKeys(value, ['status', 'failures']) &&
    ['pass', 'fail'].includes(value.status) &&
    Array.isArray(value.failures) &&
    value.failures.every(nonempty) &&
    !(value.status === 'pass' && value.failures.length) &&
    !(value.status === 'fail' && !value.failures.length)
  );
}
