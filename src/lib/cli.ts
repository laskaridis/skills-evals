/**
 * Command-line interface of `skills-evals`: prints help, scaffolds a case or
 * evaluates a suite, then persists and reports the results. The executable
 * entry is `bin.ts`; this module has no import side effects.
 *
 * @module
 */
import type { Transport } from './execution.ts';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getAgent } from './agents.ts';
import { argumentsFor } from './arguments.ts';
import { createCase, loadCases } from './cases.ts';
import { loadDeterministicChecksFor } from './checks.ts';
import { compareResults } from './comparison.ts';
import { loadJudgeControls } from './controls.ts';
import { HARNESS_VERSION } from './package.ts';
import { preflight } from './preflight.ts';
import { buildProgram } from './program.ts';
import {
  infrastructureFailure,
  observedSettings,
  report,
} from './reporting.ts';
import { buildRunResults } from './results.ts';
import { runSuite } from './suite-run.ts';
import { printHeader, printSummary } from './ui/run.ts';
import { writeJSON } from './utils.ts';

/**
 * Runs the CLI: prints help, scaffolds a case (`--create`) or evaluates a
 * suite. Sets `process.exitCode` to 2 on infrastructure failure and 130 when
 * cancelled by SIGINT or SIGTERM.
 * @param argv Arguments after the script name.
 * @param context `cwd`: project directory (see `argumentsFor`); `transport`:
 * optional replacement for spawning the agent CLI, for offline use.
 * @returns The run directory and results; nothing for help or `--create`.
 * @throws On invalid arguments, config or suite inputs, before any model call.
 */
export async function main(
  argv = process.argv.slice(2),
  {
    cwd = process.cwd(),
    transport,
  }: { cwd?: string; transport?: Transport } = {},
) {
  const options = argumentsFor(argv, cwd);

  if (options.help) {
    console.log(buildProgram().helpInformation());
    return;
  }

  if (options.create) {
    const created = await createCase(
      path.join(options.suitesDir, options.skillName),
      options.case!,
    );

    console.log(`Created ${created}`);
    console.log(
      `Edit prompt.md, expected.md and fixtures/, then run: skills-evals ${options.skillName} --case ${options.case} --model MODEL`,
    );
    return;
  }

  options.transport = transport;
  const agent = getAgent(options.agent);
  const suite = path.join(options.suitesDir, options.skillName);
  const { previous, cliVersion } = await preflight(options, suite);

  const started = Date.now();
  const runId =
    new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid;
  const directory = path.join(suite, 'artifacts', runId);

  await fs.mkdir(directory, { recursive: true });
  const cases = await loadCases(suite, options.skillName, agent.skillDir);

  // Everything loads from the live sources; skill_hash and inputs_hash record
  // which versions this run used.
  options.checkCase = options.noChecks
    ? undefined
    : (await loadDeterministicChecksFor(suite))?.checkCase;
  const controls = options.calibrate
    ? await loadJudgeControls(suite, cases)
    : null;
  const results = await buildRunResults({
    options,
    agent,
    runId,
    cliVersion,
    suite,
    repo: cwd,
    harness: HARNESS_VERSION,
  });

  const persist = async () => {
    results.observed_settings = observedSettings(results);

    if (previous) {
      results.comparison = compareResults(previous, results);
    }

    await writeJSON(path.join(directory, 'results.json'), results);
    await fs.writeFile(path.join(directory, 'report.md'), report(results));
  };

  const runtime = await fs.mkdtemp(
    path.join(os.tmpdir(), 'skill-eval-runtime-'),
  );

  const cancellation = new AbortController();
  const onInterrupt = () => cancellation.abort();

  options.signal = cancellation.signal;
  process.once('SIGINT', onInterrupt);
  process.once('SIGTERM', onInterrupt);

  try {
    await agent.prepareRuntime(runtime);

    printHeader(results, directory);
    await persist();

    await runSuite({
      options,
      runtime,
      directory,
      cases,
      controls,
      results,
      persist,
    });

    printSummary(results, directory, Date.now() - started);

    if (results.cancelled) {
      process.exitCode = 130;
    } else if (infrastructureFailure(results)) {
      process.exitCode = 2;
    }

    return { directory, results };
  } finally {
    process.removeListener('SIGINT', onInterrupt);
    process.removeListener('SIGTERM', onInterrupt);
    await fs.rm(runtime, { recursive: true, force: true });
  }
}
