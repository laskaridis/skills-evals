/**
 * Fails a run early, before any paid model call, by validating its settings,
 * cases, checks, controls, baseline, skill and agent CLI.
 *
 * @module
 */

import * as fs from 'node:fs/promises';
import path from 'node:path';
import { loadCases } from './cases.ts';
import { loadJudgeControls } from './controls.ts';
import { loadDeterministicChecksFor } from './checks.ts';
import { readJSON } from './utils.ts';
import { normalizeResults, type RunResults } from './results.ts';
import { getAgent } from './agents.ts';
import type { AgentName } from './agents/agent.ts';

/** The settings validated before a run. */
export interface PreflightOptions {
  agent?: AgentName;
  reasoning: string;
  judgeReasoning: string;
  skillName: string;
  skill: string;
  /** Baseline run: the skill is neither installed nor invoked; skill is ''. */
  noSkill?: boolean;
  /** The suite's checks are not loaded; checks are recorded as skipped. */
  noChecks?: boolean;
  case?: string;
  calibrate?: boolean;
  compare?: string;
}

/** What preflight resolved: the suite's cases, the baseline and the agent CLI version. */
export interface Preflight {
  definedCases: Awaited<ReturnType<typeof loadCases>>;
  previous: RunResults | null;
  cliVersion: string;
}

/**
 * Resolves every case, hook, baseline, control and tool a run needs.
 * @param options The run settings.
 * @param suite Path to the suite directory.
 * @throws When any of them is invalid or the agent CLI is unavailable.
 */
export async function preflight(
  options: PreflightOptions,
  suite: string,
): Promise<Preflight> {
  const agent = getAgent(options.agent);

  agent.validateReasoning(options.reasoning);
  agent.validateReasoning(options.judgeReasoning);

  const definedCases = await loadCases(
    suite,
    options.skillName,
    agent.skillDir,
  );

  if (options.case && !definedCases.some((c) => c.id === options.case)) {
    throw new Error(`Unknown case ID: ${options.case}`);
  }

  if (!options.noChecks) {
    await loadDeterministicChecksFor(suite);
  }

  if (options.calibrate) {
    await loadJudgeControls(suite, definedCases);
  }

  const previous = await _loadBaseline(options.compare);

  if (!options.noSkill) {
    await _validateSkillDir(options.skill);
  }

  return { definedCases, previous, cliVersion: agent.version() };
}

async function _loadBaseline(file: string | undefined) {
  if (!file) {
    return null;
  }

  const previous = await readJSON<RunResults>(file);

  normalizeResults(previous);

  return previous;
}

// copyTree performs the remaining nonregular-file validation, before execution.
async function _validateSkillDir(skill: string) {
  const stat = await fs.lstat(skill);

  if (
    !stat.isDirectory() ||
    !(await fs.lstat(path.join(skill, 'SKILL.md'))).isFile()
  ) {
    throw new Error('Skill requires an ordinary directory and SKILL.md');
  }
}
