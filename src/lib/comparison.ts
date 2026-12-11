/**
 * Compares a baseline run with the current run, case by case and requirement by requirement.
 *
 * @module
 */

import type { CaseResult } from './run-case.ts';
import { normalizeResults, type RunResults } from './results.ts';
import { runLimitations } from './comparison-limitations.ts';

/** Differences between a baseline run and the current run; `limitations` lists caveats that weaken the comparison. */
export interface Comparison {
  limitations: string[];
  changes: ComparisonChange[];
  added_cases: string[];
  removed_cases: string[];
  excluded_cases: string[];
  added_requirements: RequirementChange[];
  removed_requirements: RequirementChange[];
}

/**
 * Compares a baseline run with the current run, matching cases by `skill/case`.
 *
 * @param previousValue Baseline results (parsed `results.json` from `--compare`).
 * @param currentValue Results of the current run.
 * @returns Status changes per channel and requirement; added, removed and
 *   excluded cases and requirements; and limitations where the runs are not
 *   like-for-like.
 * @throws If either value is not valid version-2 results.
 */
export function compareResults(
  previousValue: unknown,
  currentValue: unknown,
): Comparison {
  const previous = normalizeResults(previousValue);
  const current = normalizeResults(currentValue);
  const limitations = runLimitations(previous, current);
  const changes: ComparisonChange[] = [];
  const addedCases: string[] = [];
  const removedCases: string[] = [];
  const addedRequirements: RequirementChange[] = [];
  const removedRequirements: RequirementChange[] = [];
  const excludedCases: string[] = [];

  const key = (run: RunResults, c: CaseResult) => `${run.skill}/${c.case}`;
  const oldCases = new Map(previous.cases.map((c) => [key(previous, c), c]));
  const newCases = new Map(current.cases.map((c) => [key(current, c), c]));

  for (const [caseKey, after] of newCases) {
    const before = oldCases.get(caseKey);

    if (!before) {
      addedCases.push(caseKey);
      continue;
    }

    if (
      before.input_hash !== after.input_hash &&
      before.input_hash !== undefined &&
      after.input_hash !== undefined
    ) {
      limitations.push(`${caseKey}: case inputs differ`);
    }

    for (const channel of ['execution', 'checks', 'judge'] as const) {
      const from = before[channel].status;
      const to = after[channel].status;

      changes.push({
        skill: current.skill,
        case: after.case,
        channel,
        before: from,
        after: to,
        direction: _direction(from, to),
      });
    }

    // Without verdicts from both sides, the judge channel already shows why.
    if (before.judge.status !== 'ok' || after.judge.status !== 'ok') {
      continue;
    }

    const oldIds = new Map(before.judge.verdicts.map((v) => [v.id, v]));
    const newIds = new Map(after.judge.verdicts.map((v) => [v.id, v]));

    for (const [id, verdict] of newIds) {
      if (!oldIds.has(id)) {
        addedRequirements.push({ skill: current.skill, case: after.case, id });
        continue;
      }

      const old = oldIds.get(id)!;

      changes.push({
        skill: current.skill,
        case: after.case,
        channel: 'requirement',
        requirement: id,
        before: old.status,
        after: verdict.status,
        direction: _direction(old.status, verdict.status),
      });
    }

    for (const id of oldIds.keys()) {
      if (!newIds.has(id)) {
        removedRequirements.push({
          skill: current.skill,
          case: after.case,
          id,
        });
      }
    }
  }

  for (const caseKey of oldCases.keys()) {
    if (!newCases.has(caseKey)) {
      if (current.selection?.case && previous.skill === current.skill) {
        excludedCases.push(caseKey);
      } else {
        removedCases.push(caseKey);
      }
    }
  }

  return {
    limitations,
    changes,
    added_cases: addedCases,
    removed_cases: removedCases,
    added_requirements: addedRequirements,
    removed_requirements: removedRequirements,
    excluded_cases: excludedCases,
  };
}

interface ComparisonChange {
  skill: string;
  case: string;
  channel: string;
  requirement?: string;
  before: unknown;
  after: unknown;
  direction: string;
}

interface RequirementChange {
  skill: string;
  case: string;
  id: string;
}

function _direction(from: unknown, to: unknown) {
  if (from === to) {
    return 'unchanged';
  }

  if (from === 'fail' && to === 'pass') {
    return 'improvement';
  }

  return from === 'pass' && to === 'fail'
    ? 'regression'
    : 'availability_change';
}
