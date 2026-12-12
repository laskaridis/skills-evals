/**
 * Checks the judge against known answers by judging each control specimen of a
 * suite and comparing the verdicts with the expected ones.
 *
 * @module
 */

import type { Control } from './controls.ts';
import type { CaseDefinition } from '../cases/cases.ts';
import { judge, type JudgeOptions, type JudgeResult } from './judging.ts';
import path from 'node:path';

/**
 * Result of judging known-answer controls. Overall `status` is 'pass',
 * 'grader_disagreement', 'judge_error', 'unavailable' or 'harness_error'; `controls`
 * is present only when controls were judged.
 */
export interface CalibrationResult {
  status: string;
  reason?: string;
  controls?: {
    id: string;
    case: string;
    expected: Control['expected'];
    judge: JudgeResult;
    status: string;
  }[];
}

/**
 * Judges every control and compares its verdicts with the expected ones.
 * @param options Judge settings.
 * @param runtime Runtime directory passed to the judge.
 * @param runDirectory Run output directory; judge output goes under calibration/<control>.
 * @param cases The suite's cases; every control's case must be among them.
 * @param controls The suite's controls, or null when it has none.
 * @returns 'unavailable' without controls, otherwise the per-control results.
 * Never throws: a failure yields 'harness_error' with the controls judged so far.
 */
export async function calibrate(
  options: JudgeOptions,
  runtime: string,
  runDirectory: string,
  cases: CaseDefinition[],
  controls: Control[] | null,
): Promise<CalibrationResult> {
  if (!controls) {
    return {
      status: 'unavailable',
      reason: 'This suite has no judge-controls/controls.yml.',
    };
  }

  const results: NonNullable<CalibrationResult['controls']> = [];

  try {
    for (const control of controls) {
      const item = cases.find((c) => c.id === control.caseId)!;
      const inputFiles: Record<string, string> = {};
      const fs = await import('node:fs/promises');

      for (const file of item.fixtureFiles) {
        inputFiles[file] = await fs.readFile(
          path.join(item.fixtures, file),
          'utf8',
        );
      }

      const result = await judge(
        options,
        runtime,
        path.join(runDirectory, 'calibration', control.id),
        item.requirements,
        {
          stage: 'calibration',
          input_files: inputFiles,
          prompt: item.prompt,
          workspace_files: { ...inputFiles, ...control.generatedFiles },
          final_response: control.finalResponse,
        },
      );

      results.push({
        id: control.id,
        case: control.caseId,
        expected: control.expected,
        judge: result,
        status:
          result.status !== 'ok'
            ? 'judge_error'
            : result.verdicts.every((f) => f.status === control.expected[f.id])
              ? 'pass'
              : 'grader_disagreement',
      });
    }

    return {
      status: results.some((c) => c.status === 'judge_error')
        ? 'judge_error'
        : results.some((c) => c.status === 'grader_disagreement')
          ? 'grader_disagreement'
          : 'pass',
      controls: results,
    };
  } catch (error: any) {
    return {
      status: 'harness_error',
      reason: error.stack ?? error.message,
      controls: results,
    };
  }
}
