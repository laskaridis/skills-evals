/**
 * Runs one case in an isolated workspace: agent, deterministic checks, judge,
 * then archives the workspace and writes `result.json`.
 *
 * @module
 */

import type { CaseDefinition } from '../cases/cases.ts';
import type { CheckCase, CheckResult } from '../checks/checks.ts';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { writeJSON } from '../utils.ts';
import { gitChangedFiles, gitTree } from '../git.ts';
import { archiveWorkspace } from '../workspace.ts';
import { getAgent } from '../agents/registry.ts';
import { prepareWorkspace, workspaceContents } from './case-workspace.ts';
import { invoke, type Execution } from '../agents/execution.ts';
import {
  judge,
  type JudgeOptions,
  type JudgeResult,
} from '../judge/judging.ts';
import { runChecks } from '../checks/run.ts';

/** Settings for running one case. */
export interface CaseOptions extends JudgeOptions {
  skillName: string;
  skill: string;
  /** Baseline run: the skill is neither installed nor invoked; skill is ''. */
  noSkill?: boolean;
  /** The suite's checks are not loaded; checks are recorded as skipped. */
  noChecks?: boolean;
  /** The suite's deterministic checks, if it has any. */
  checkCase?: CheckCase;
}

/** Full result of one case: agent calls, checks and the judge result with its verdicts. */
export interface CaseResult {
  case: string;
  execution: { status: string; calls: Execution[]; error?: string };
  checks: CheckResult;
  judge: JudgeResult;
  harness_error?: string;
}

/**
 * Runs `item` once and resolves to its result. Setup, agent, check and judge
 * failures are recorded in the result (statuses, `harness_error`), not thrown. Writes the archived
 * workspace and `result.json` under `runDirectory/<case id>`, and always removes
 * the temporary workspace.
 */
export async function runCase(
  options: CaseOptions,
  runtime: string,
  runDirectory: string,
  item: CaseDefinition,
): Promise<CaseResult> {
  const agent = getAgent(options.agent);
  const directory = path.join(runDirectory, item.id);
  const skillPath = `${agent.skillDir}/${options.skillName}`;

  await fs.mkdir(directory, { recursive: true });
  const workspace = await fs.mkdtemp(
    path.join(os.tmpdir(), `skill-eval-${item.id}-`),
  );
  const baseline = `${workspace}.baseline`;
  const result: CaseResult = {
    case: item.id,
    execution: { status: 'not_run', calls: [] },
    checks: { status: 'not_run', failures: [] },
    judge: { status: 'not_run', verdicts: [] },
  };
  let initial: string | null = null;
  let finalResponse = '';
  let checksRan = false;
  let invokingAgent = false;

  const check = async () => {
    if (!initial || checksRan) {
      return;
    }

    if (options.noChecks) {
      result.checks = { status: 'skipped', failures: [] };
      return;
    }

    if (!options.checkCase) {
      return;
    }

    checksRan = true;
    let changedFiles: string[];

    // Also runs from `finally`, so it must not throw.
    try {
      changedFiles = gitChangedFiles(workspace, baseline, initial);
    } catch (error: any) {
      result.checks = { status: 'error', failures: [error.message] };
      result.harness_error = error.message;
      return;
    }

    const { checks, error } = await runChecks(options.checkCase, {
      caseId: item.id,
      workspace,
      changedFiles,
      finalResponse,
    });

    result.checks = checks;

    if (error) {
      result.harness_error = error;
    }
  };

  try {
    await prepareWorkspace(
      workspace,
      item,
      options.noSkill
        ? undefined
        : { source: options.skill, target: skillPath },
    );
    initial = gitTree(workspace, baseline);
    const inputFiles = await workspaceContents(workspace, skillPath);
    const prompt = options.noSkill
      ? item.prompt
      : agent.skillPrompt(options.skillName, item.prompt);

    invokingAgent = true;
    const execution = await (options.transport ?? invoke)(
      options,
      runtime,
      workspace,
      path.join(directory, 'agent'),
      prompt,
    );

    invokingAgent = false;

    result.execution.calls.push(execution);
    result.execution.status = execution.status;
    finalResponse = execution.final_response;

    if (execution.status !== 'ok') {
      return result;
    }

    await check();
    result.judge = await judge(
      options,
      runtime,
      path.join(directory, 'judge-quality'),
      item.requirements,
      {
        input_files: inputFiles,
        prompt: item.prompt,
        final_response: finalResponse,
        workspace_files: await workspaceContents(workspace, skillPath),
        deterministic_checks: result.checks,
      },
    );

    return result;
  } catch (error: any) {
    result.harness_error = error.stack ?? error.message;

    if (invokingAgent || result.execution.status === 'not_run') {
      result.execution.status = 'execution_error';
    }

    return result;
  } finally {
    try {
      await check();
      await archiveWorkspace(workspace, directory, 'workspace');
      await writeJSON(path.join(directory, 'result.json'), result);
    } finally {
      await fs.rm(workspace, { recursive: true, force: true });
      await fs.rm(baseline, { recursive: true, force: true });
    }
  }
}
