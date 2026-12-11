/**
 * Shared test setup: temporary directories, file writing, PATH overrides and a
 * synthetic case with its judge findings.
 *
 * @module
 */

import type { TestContext } from 'vitest';
import type { CaseDefinition, Requirement } from '../src/lib/cases.ts';
import type { JudgeVerdict } from '../src/lib/judging.ts';
import type { RunOptions } from '../src/lib/arguments.ts';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

type JudgeReply = { findings: JudgeVerdict[] };

/** Root of this package. */
export const EVALS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

/** The single requirement of the synthetic case. */
export const requirements: Requirement[] = [
  { id: 'accurate', text: 'Accurate document.' },
];

/** Creates a directory that is removed when the test finishes. */
export async function temporary(t: TestContext) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'eval-unit-'));

  t.onTestFinished(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

/** Writes `value` to `root/file`, creating parent directories; returns the path. */
export async function put(
  root: string,
  file: string,
  value: string | Buffer = '',
) {
  const target = path.join(root, file);

  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, value);
  return target;
}

/**
 * Declares one judge control, "prepared", that expects every criterion of the
 * case to pass for a final message of "Done" and no generated files.
 * @param suite Path to the suite directory to write judge-controls/ into.
 */
export async function putControl(suite: string, caseId: string) {
  await put(
    suite,
    'judge-controls/controls.yml',
    `version: 1\ncontrols:\n  prepared:\n    case: ${caseId}\n    default: pass\n`,
  );
  await put(suite, 'judge-controls/fixtures/prepared/final-message.md', 'Done');
}

/** Puts `bin` first on PATH and restores the previous PATH when the test finishes. */
export function withPath(t: TestContext, bin: string) {
  const oldPath = process.env.PATH;

  t.onTestFinished(() => {
    process.env.PATH = oldPath;
  });
  process.env.PATH = `${bin}${path.delimiter}${oldPath}`;
}

/** A judge reply giving every requirement in `req` the same `status`. */
export function finding(
  req: Requirement[] = requirements,
  status = 'pass',
  extra = {},
): JudgeReply {
  return {
    findings: req.map((r) => ({
      id: r.id,
      status: status as JudgeVerdict['status'],
      evidence: ['document.md: output'],
    })),
    ...extra,
  };
}

/** A synthetic skill and case on disk, with run options pointing at them. */
export async function fixture(
  t: TestContext,
): Promise<{ root: string; options: RunOptions; item: CaseDefinition }> {
  const root = await temporary(t);
  const fixtures = path.join(root, 'fixtures');

  await put(fixtures, 'document.md', 'Old');
  await put(root, 'skill/SKILL.md', '# Synthetic');
  return {
    root,
    options: {
      model: 'fake',
      judgeModel: 'fake',
      reasoning: 'high',
      judgeReasoning: 'high',
      skillName: 'synthetic',
      skill: path.join(root, 'skill'),
      skillsDir: root,
      suitesDir: root,
      grading: path.join(EVALS, 'grading'),
    },
    item: {
      id: 'basic',
      fixtures,
      fixtureFiles: ['document.md'],
      inputHash: 'fixture-hash',
      prompt: 'Improve document.',
      requirements,
    },
  };
}
