/**
 * Validates the declarations in a suite's judge-controls/controls.yml against
 * the suite's cases.
 *
 * @module
 */

import type { CaseDefinition } from '../cases/cases.ts';
import type { JudgeVerdict } from './judging.ts';
import { exactKeys, object } from '../utils.ts';

/** A control as declared in controls.yml, before its fixture is read. */
export interface ControlDeclaration {
  id: string;
  caseId: string;
  /** Why the specimen is good or bad; documentation only. */
  description?: string;
  /** The verdict the judge must reach for every requirement of the case. */
  expected: Record<string, JudgeVerdict['status']>;
}

/** The case fields controls are validated against: id and requirements. */
export type ControlCases = Pick<CaseDefinition, 'id' | 'requirements'>[];

/**
 * Validates a parsed controls.yml and expands each control's default and
 * expect overrides to a verdict for every requirement of its case.
 * @param document The parsed controls.yml contents.
 * @param cases The suite's cases; controls must name one and its requirements.
 * @returns The declarations in document order.
 * @throws When the document or any control declaration is invalid.
 */
export function validateControls(
  document: unknown,
  cases: ControlCases,
): ControlDeclaration[] {
  if (!exactKeys(document, ['version', 'controls']) || document.version !== 1) {
    throw new Error('controls.yml must contain only version: 1 and controls');
  }

  if (!object(document.controls) || !Object.keys(document.controls).length) {
    throw new Error('controls.yml must define at least one control');
  }

  return Object.entries(document.controls).map(([id, control]) => {
    const item = cases.find((c) => object(control) && c.id === control.case);

    if (!IDENTIFIER.test(id) || !item) {
      throw new Error(`Invalid control ID or unknown case: ${id}`);
    }

    const criteria = item.requirements.map((r) => r.id);
    const expect = control.expect ?? {};

    if (
      !Object.keys(control).every((key) => CONTROL_KEYS.includes(key)) ||
      !['string', 'undefined'].includes(typeof control.description) ||
      !STATUSES.includes(control.default) ||
      !object(expect) ||
      !Object.entries(expect).every(
        ([criterion, status]) =>
          criteria.includes(criterion) && STATUSES.includes(status),
      )
    ) {
      throw new Error(`Invalid control declaration: ${id}`);
    }

    return {
      id,
      caseId: item.id,
      ...(control.description === undefined
        ? {}
        : { description: control.description }),
      expected: Object.fromEntries(
        criteria.map((c): [string, JudgeVerdict['status']] => [
          c,
          expect[c] ?? control.default,
        ]),
      ),
    };
  });
}

const IDENTIFIER = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;

const STATUSES: unknown[] = ['pass', 'fail', 'ungradable'];

const CONTROL_KEYS = ['case', 'description', 'default', 'expect'];
