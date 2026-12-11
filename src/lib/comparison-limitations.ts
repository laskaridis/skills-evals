/**
 * Lists the run-level differences that keep a baseline and a current run from being like-for-like.
 *
 * @module
 */

import type { RunResults } from './results.ts';

/**
 * Explains why two runs are not like-for-like: differing hashes, harness
 * revisions or versions, settings, skills or case selections.
 *
 * @param previous Normalized baseline results.
 * @param current Normalized results of the current run.
 * @returns Human-readable limitations, empty when the runs are comparable.
 */
export function runLimitations(
  previous: RunResults,
  current: RunResults,
): string[] {
  const limitations: string[] = [];

  for (const key of ['inputs_hash', 'skill_hash'] as const) {
    if (previous[key] !== current[key]) {
      limitations.push(`${key} differs`);
    }
  }

  const harness = _harnessLimitation(previous.harness_git, current.harness_git);

  if (harness) {
    limitations.push(harness);
  }

  const version = _harnessVersionLimitation(
    previous.harness_version,
    current.harness_version,
  );

  if (version) {
    limitations.push(version);
  }

  limitations.push(..._settingsLimitations(previous, current));

  if (previous.skill !== current.skill) {
    limitations.push(
      `Skills differ: ${previous.skill} versus ${current.skill}; cases are not matched across skills`,
    );
  }

  if (current.selection?.case) {
    limitations.push(
      `Current run selected only case ${current.selection.case}; other baseline cases are excluded, not removed`,
    );
  }

  if (previous.selection?.case) {
    limitations.push(
      `Baseline selected only case ${previous.selection.case}; baseline case availability is partial`,
    );
  }

  return limitations;
}

type HarnessGit = NonNullable<RunResults['harness_git']>;

// Results recorded before --agent, --no-skill and --no-checks existed were
// produced by Codex with the skill installed and the checks run.
function _withDefaults(settings: RunResults['settings']) {
  return {
    agent: 'codex',
    skill_mode: 'installed',
    checks_mode: 'run',
    ...settings,
  };
}

function _settingsLimitations(previous: RunResults, current: RunResults) {
  const limitations: string[] = [];
  const previousSettings = _withDefaults(previous.settings);
  const currentSettings = _withDefaults(current.settings);

  if (previousSettings.agent !== currentSettings.agent) {
    limitations.push(
      `Agent differs (${previousSettings.agent} vs ${currentSettings.agent}); results are not like-for-like`,
    );
  }

  if (previousSettings.skill_mode !== currentSettings.skill_mode) {
    const sides =
      previousSettings.skill_mode === 'none'
        ? 'baseline ran without the skill, current ran with it'
        : 'baseline ran with the skill, current ran without it';

    limitations.push(
      `With/without-skill comparison: ${sides}; changes reflect the skill's presence, not an edit to it`,
    );
  }

  if (previousSettings.checks_mode !== currentSettings.checks_mode) {
    const side =
      previousSettings.checks_mode === 'skipped' ? 'baseline' : 'current';

    limitations.push(
      `Checks were skipped in the ${side} run; checks changes are not comparable`,
    );
  }

  if (JSON.stringify(previousSettings) !== JSON.stringify(currentSettings)) {
    limitations.push('Runtime settings differ');
  }

  if (
    JSON.stringify(previous.observed_settings) !==
    JSON.stringify(current.observed_settings)
  ) {
    limitations.push('Observed CLI settings or their availability differ');
  }

  return limitations;
}

function _harnessSides(
  previous: HarnessGit | undefined,
  current: HarnessGit | undefined,
  predicate: (git: HarnessGit | undefined) => boolean,
) {
  const sides = [
    predicate(previous) ? 'baseline' : '',
    predicate(current) ? 'current' : '',
  ].filter(Boolean);

  return sides.join(' and ');
}

function _harnessLimitation(
  previous: HarnessGit | undefined,
  current: HarnessGit | undefined,
) {
  const unknown = _harnessSides(
    previous,
    current,
    (git) => !git || !git.commit || git.dirty === null,
  );

  if (unknown) {
    return `Harness revision is unknown for the ${unknown} run; harness changes cannot be ruled out`;
  }

  const dirty = _harnessSides(previous, current, (git) => git!.dirty === true);

  if (dirty) {
    return `Harness working tree was dirty for the ${dirty} run; the recorded commit does not identify the harness code, so harness changes cannot be ruled out`;
  }

  if (previous!.commit !== current!.commit) {
    return `Harness commits differ (${previous!.commit!.slice(0, 7)} vs ${current!.commit!.slice(0, 7)}); changes to execution, evidence or comparison code may affect results`;
  }

  return undefined;
}

function _harnessVersionLimitation(
  previous: string | undefined,
  current: string | undefined,
) {
  const unknown = [!previous && 'baseline', !current && 'current']
    .filter(Boolean)
    .join(' and ');

  if (unknown) {
    return `Harness version is unknown for the ${unknown} run; harness changes cannot be ruled out`;
  }

  return previous === current
    ? undefined
    : `Harness versions differ (${previous} vs ${current}); changes to execution, evidence or comparison code may affect results`;
}
