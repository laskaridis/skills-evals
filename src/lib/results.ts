/**
 * Defines the results format of a run, as saved in `results.json`: creates the
 * initial results of a run and validates previously saved ones.
 *
 * @module
 */

import type { Agent } from './agents/agent.ts';
import type { CaseResult } from './run-case.ts';
import type { Comparison } from './comparison.ts';
import type { CalibrationResult } from './calibration.ts';
import { object, type JsonRecord } from './utils.ts';
import { gitState } from './git.ts';
import { hashInputs, hashSkill } from './run-inputs.ts';
import { TIMEOUT, type ExecutionOptions } from './execution.ts';

/**
 * Persisted result of a run. `format_version` must equal `RESULTS_VERSION`;
 * other versions are rejected when loading a baseline.
 */
export interface RunResults {
  format_version: number;
  skill: string;
  cases: CaseResult[];
  run_id?: string;
  selection?: { case: string | null };
  settings: JsonRecord;
  skill_hash?: string;
  inputs_hash?: string;
  /** Git state of the project directory the run started from. */
  harness_git?: { commit: string | null; dirty: boolean | null };
  /** Harness package that ran, as `name@version`; absent in older results. */
  harness_version?: string;
  observed_settings?: JsonRecord;
  calibration?: CalibrationResult;
  comparison?: Comparison;
  cancelled?: boolean;
}

/** The run settings that results record. */
export interface ResultsOptions extends ExecutionOptions {
  skillName: string;
  skill: string;
  /** Baseline run: the skill is neither installed nor invoked; skill is ''. */
  noSkill?: boolean;
  /** The suite's checks are not loaded; checks are recorded as skipped. */
  noChecks?: boolean;
  grading: string;
  case?: string;
}

/** What `buildRunResults` needs to know about the run it records. */
export interface RunResultsSource {
  options: ResultsOptions;
  agent: Agent;
  runId: string;
  cliVersion: string;
  /** Live suite directory; `options.skill` and `options.grading` point at live sources. */
  suite: string;
  /** Project directory the run started from, whose Git state is recorded. */
  repo: string;
  /** Harness package that runs, as `name@version`. */
  harness: string;
}

/**
 * Creates the results of a run before any case has run. Reads the skill, grading
 * and suite files to record their hashes.
 *
 * Throws if any hashed input is not an ordinary file.
 */
export async function buildRunResults({
  options,
  agent,
  runId,
  cliVersion,
  suite,
  repo,
  harness,
}: RunResultsSource): Promise<RunResults> {
  const skillHash = options.noSkill ? 'none' : await hashSkill(options.skill);
  const inputsHash = await hashInputs(suite, options.grading);

  return {
    format_version: RESULTS_VERSION,
    skill: options.skillName,
    run_id: runId,
    selection: { case: options.case ?? null },
    skill_hash: skillHash,
    inputs_hash: inputsHash,
    harness_git: gitState(repo),
    harness_version: harness,
    settings: {
      agent: agent.name,
      skill_mode: options.noSkill ? 'none' : 'installed',
      checks_mode: options.noChecks ? 'skipped' : 'run',
      model: options.model,
      judge_model: options.judgeModel,
      reasoning: options.reasoning,
      judge_reasoning: options.judgeReasoning,
      cli_version: cliVersion,
      node_version: process.version,
      platform: `${process.platform}/${process.arch}`,
      timeout_ms: options.timeout ?? TIMEOUT,
      ...agent.settings(),
      runs_per_case: 1,
    },
    cases: [],
  };
}

/**
 * Validates parsed results, such as a baseline file, and returns the same
 * object. Only the `RESULTS_VERSION` format is accepted; throws on any other.
 *
 * Checks only `format_version`, `skill`, `cases` and, per case, `case`,
 * `execution`, `checks` and `judge.verdicts`. Other fields are not validated.
 */
export function normalizeResults(value: unknown): RunResults {
  if (!object(value) || !Array.isArray(value.cases)) {
    throw new Error('Unsupported baseline format: missing cases');
  }

  if (value.format_version !== RESULTS_VERSION) {
    throw new Error(
      `Unsupported baseline format: found version ${value.format_version}, expected version ${RESULTS_VERSION}`,
    );
  }

  if (
    typeof value.skill !== 'string' ||
    value.cases.some(
      (c) =>
        typeof c.case !== 'string' ||
        !c.execution ||
        !c.checks ||
        !Array.isArray(c.judge?.verdicts),
    )
  ) {
    throw new Error(`Invalid version-${RESULTS_VERSION} results`);
  }

  return value as RunResults;
}

const RESULTS_VERSION = 3;
