import type { TransportCall } from './helpers.ts';
import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs/promises')>()),
}));

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { argumentsFor, main } from '../src/lib/cli.ts';
import {
  temporary,
  put,
  putControl,
  fakeCodex,
  fakeTransport,
  EVALS,
} from './helpers.ts';
import { readJSON } from '../src/lib/utils.ts';

test('arguments resolve defaults and all supported overrides', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const a = argumentsFor(['plan', '--model', 'agent'], root);
  const b = argumentsFor(
    [
      'plan',
      '--model',
      'a',
      '--judge-model',
      'b',
      '--reasoning',
      'low',
      '--judge-reasoning',
      'medium',
      '--skill',
      'candidate',
      '--compare',
      'baseline.json',
      '--case',
      'complete',
      '--calibrate',
    ],
    root,
  );
  const help = argumentsFor(['--help'], root);

  // Then
  assert.equal(a.judgeModel, 'agent');
  assert.equal(a.reasoning, 'high');
  assert.equal(a.judgeReasoning, 'high');
  assert.equal(a.skill, path.join(root, 'skills/plan'));

  assert.equal(b.skill, path.join(root, 'candidate'));
  assert.equal(b.compare, path.join(root, 'baseline.json'));
  assert.equal(b.case, 'complete');
  assert.equal(b.calibrate, true);
  assert.equal(b.judgeReasoning, 'medium');

  assert.equal(help.help, true);
});

test('flags accept the --flag=value form', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(['plan', '--model=m', '--case=c'], root);

  // Then
  assert.equal(options.model, 'm');
  assert.equal(options.case, 'c');
});

test('no-skill flag selects a suite without resolving a skill directory', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(
    ['plan', '--model', 'agent', '--no-skill'],
    root,
  );

  // Then
  assert.equal(options.noSkill, true);
  assert.equal(options.skillName, 'plan');
  assert.equal(options.skill, '');
});

test('no-skill flag cannot be combined with a skill directory', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const act = () =>
    argumentsFor(
      ['plan', '--model', 'a', '--no-skill', '--skill', 'candidate'],
      root,
    );

  // Then
  assert.throws(act, /--no-skill and --skill are mutually exclusive/);
});

test('no-checks flag skips the suite checks and keeps the skill', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(
    ['plan', '--model', 'agent', '--no-checks'],
    root,
  );
  const defaults = argumentsFor(['plan', '--model', 'agent'], root);

  // Then
  assert.equal(options.noChecks, true);
  assert.equal(options.skill, path.join(root, 'skills/plan'));

  assert.ok(!defaults.noChecks);
});

test('create flag needs a case but no model', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(['plan', '--case', 'x', '--create'], root);
  const act = () => argumentsFor(['plan', '--create'], root);

  // Then
  assert.equal(options.create, true);
  assert.equal(options.case, 'x');
  assert.throws(act, /--case/);
});

const CONFIG = [
  'execution:',
  '  agent: claude',
  '  agent_model: config-model',
  '  agent_reasoning: low',
  '  skill_dir: candidate/plan',
].join('\n');

test('config file supplies settings and judge defaults follow them', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);

  // When
  const options = argumentsFor(['plan'], root);

  // Then
  assert.equal(options.agent, 'claude');
  assert.equal(options.model, 'config-model');
  assert.equal(options.reasoning, 'low');

  assert.equal(options.judgeModel, 'config-model');
  assert.equal(options.judgeReasoning, 'low');

  assert.equal(options.skill, path.join(root, 'candidate/plan'));
});

test('CLI flags override the config file', async (t) => {
  // Given
  const root = await temporary(t);

  await put(
    root,
    'skills-evals.config.yml',
    `${CONFIG}\n  judge_model: config-judge\n  judge_reasoning: medium\n`,
  );

  // When
  const options = argumentsFor(
    [
      'plan',
      '--agent',
      'codex',
      '--model',
      'cli-model',
      '--reasoning',
      'xhigh',
      '--judge-model',
      'cli-judge',
      '--judge-reasoning',
      'minimal',
      '--skill',
      'other',
    ],
    root,
  );

  // Then
  assert.equal(options.agent, 'codex');
  assert.equal(options.model, 'cli-model');
  assert.equal(options.reasoning, 'xhigh');
  assert.equal(options.judgeModel, 'cli-judge');
  assert.equal(options.judgeReasoning, 'minimal');
  assert.equal(options.skill, path.join(root, 'other'));
});

test('no-skill flag overrides a config skill directory', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);

  // When
  const options = argumentsFor(['plan', '--no-skill'], root);

  // Then
  assert.equal(options.noSkill, true);
  assert.equal(options.skill, '');
});

test('config flag reads an explicit file and resolves its skill directory', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'nested/custom.yml', CONFIG);

  // When
  const options = argumentsFor(['plan', '--config', file], root);

  // Then
  assert.equal(options.config, file);
  assert.equal(options.model, 'config-model');
  assert.equal(options.skill, path.join(root, 'nested/candidate/plan'));
});

test('config flag rejects a missing file, also when creating a case', async (t) => {
  // Given
  const root = await temporary(t);
  const file = path.join(root, 'missing.yml');

  // When
  const run = () =>
    argumentsFor(['plan', '--model', 'm', '--config', file], root);
  const create = () =>
    argumentsFor(['plan', '--case', 'x', '--create', '--config', file], root);

  // Then
  assert.throws(run, /Cannot read config file/);
  assert.throws(create, /Cannot read config file/);
});

test('config flag resolves a relative path against the project directory', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'custom.yml', CONFIG);

  // When
  const options = argumentsFor(['plan', '--config', 'custom.yml'], root);

  // Then
  assert.equal(options.config, file);
  assert.equal(options.model, 'config-model');
});

test('CLI model and reasoning set the judge defaults over the config file', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);

  // When
  const options = argumentsFor(
    ['plan', '--model', 'cli-model', '--reasoning', 'xhigh'],
    root,
  );

  // Then
  assert.equal(options.model, 'cli-model');
  assert.equal(options.judgeModel, 'cli-model');

  assert.equal(options.reasoning, 'xhigh');
  assert.equal(options.judgeReasoning, 'xhigh');
});

test('root config skill directory must match the suite name', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'skills-evals.config.yml', CONFIG);

  await put(
    root,
    'evals/skills/review/config.yml',
    'execution:\n  agent: codex\n',
  );

  // When
  const act = () => argumentsFor(['review'], root);

  // Then
  assert.throws(act, {
    message: `execution.skill_dir in ${file} points to 'plan' but the suite is 'review'; use --skill or --no-skill`,
  });
});

test('skill flags bypass a mismatched root config skill directory', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);

  // When
  const baseline = argumentsFor(['review', '--no-skill'], root);
  const explicit = argumentsFor(['review', '--skill', 'other/review'], root);

  // Then
  assert.equal(baseline.skill, '');
  assert.equal(explicit.skill, path.join(root, 'other/review'));
});

test('suite config skill directory overrides a mismatched root one', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);
  await put(
    root,
    'evals/skills/review/config.yml',
    'execution:\n  skill_dir: ../../../other\n',
  );

  // When
  const options = argumentsFor(['review'], root);

  // Then
  assert.equal(options.skill, path.join(root, 'other'));
});

test('suite config overrides the root config per key', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', CONFIG);
  await put(
    root,
    'evals/skills/plan/config.yml',
    'execution:\n  agent_model: suite-model\n  skill_dir: ../../../plan-v2\n',
  );

  // When
  const options = argumentsFor(['plan'], root);

  // Then
  assert.equal(options.model, 'suite-model');
  assert.equal(options.judgeModel, 'suite-model');

  assert.equal(options.agent, 'claude');
  assert.equal(options.reasoning, 'low');

  assert.equal(options.skill, path.join(root, 'plan-v2'));
});

test('config flag overrides the suite and root configs and flags override all', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(
    root,
    'custom.yml',
    'execution:\n  agent_model: file-model\n  judge_model: file-judge\n  skill_dir: any-name\n',
  );

  await put(
    root,
    'skills-evals.config.yml',
    `${CONFIG}\n  judge_reasoning: medium\n`,
  );
  await put(
    root,
    'evals/skills/plan/config.yml',
    'execution:\n  agent_model: suite-model\n  agent_reasoning: xhigh\n',
  );

  // When
  const layered = argumentsFor(['plan', '--config', file], root);
  const flagged = argumentsFor(
    [
      'plan',
      '--config',
      file,
      '--model',
      'cli-model',
      '--reasoning',
      'minimal',
    ],
    root,
  );

  // Then
  assert.equal(layered.model, 'file-model');
  assert.equal(layered.judgeModel, 'file-judge');
  assert.equal(layered.reasoning, 'xhigh');
  assert.equal(layered.judgeReasoning, 'medium');
  assert.equal(layered.agent, 'claude');
  assert.equal(layered.skill, path.join(root, 'any-name'));

  assert.equal(flagged.model, 'cli-model');
  assert.equal(flagged.judgeModel, 'file-judge');
  assert.equal(flagged.reasoning, 'minimal');
  assert.equal(flagged.judgeReasoning, 'medium');
});

test('an invalid suite config fails, also when creating a case', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'evals/skills/plan/config.yml', 'execution: [');

  // When
  const run = () => argumentsFor(['plan', '--model', 'm'], root);
  const create = () => argumentsFor(['plan', '--case', 'x', '--create'], root);

  // Then
  assert.throws(run, { message: new RegExp(`^Invalid YAML in ${file}`) });
  assert.throws(create, { message: new RegExp(`^Invalid YAML in ${file}`) });
});

test('model is required from the CLI or the config file', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', 'execution:\n  agent: claude\n');

  // When
  const act = () => argumentsFor(['plan'], root);

  // Then
  assert.throws(act, {
    message:
      '--model is required (or execution.agent_model in a config file); use --help',
  });
});

test('paths default to skills/ and evals/skills/ in the project directory', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(['plan', '--model', 'm'], root);

  // Then
  assert.equal(options.skillsDir, path.join(root, 'skills'));
  assert.equal(options.suitesDir, path.join(root, 'evals/skills'));
  assert.equal(options.skill, path.join(root, 'skills/plan'));
  assert.equal(options.grading, path.join(EVALS, 'grading'));
});

test('project config paths relocate skills, suites, grading and the suite config', async (t) => {
  // Given
  const root = await temporary(t);

  await put(
    root,
    'skills-evals.config.yml',
    'paths:\n  skills: agent/skills\n  suites: tests/suites\n  grading: my-grading\n',
  );
  await put(
    root,
    'tests/suites/plan/config.yml',
    'execution:\n  agent_model: suite-model\n',
  );

  // When
  const options = argumentsFor(['plan'], root);

  // Then
  assert.equal(options.skill, path.join(root, 'agent/skills/plan'));
  assert.equal(options.suitesDir, path.join(root, 'tests/suites'));
  assert.equal(options.grading, path.join(root, 'my-grading'));
  assert.equal(options.model, 'suite-model');
});

test('config flag paths override the project config paths', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'ci/custom.yml', 'paths:\n  suites: suites\n');

  await put(
    root,
    'skills-evals.config.yml',
    'paths:\n  skills: s\n  suites: x\n',
  );

  // When
  const options = argumentsFor(
    ['plan', '--model', 'm', '--config', file],
    root,
  );

  // Then
  assert.equal(options.suitesDir, path.join(root, 'ci/suites'));
  assert.equal(options.skillsDir, path.join(root, 's'));
});

test('path flags override all config files and resolve against the project directory', async (t) => {
  // Given
  const root = await temporary(t);
  const file = await put(root, 'custom.yml', 'paths:\n  suites: a\n');

  await put(root, 'skills-evals.config.yml', 'paths:\n  skills: b\n');

  // When
  const options = argumentsFor(
    [
      'plan',
      '--model',
      'm',
      '--config',
      file,
      '--skills-dir',
      'my/skills',
      '--suites-dir',
      'my/suites',
      '--grading-dir',
      'my/grading',
    ],
    root,
  );

  // Then
  assert.equal(options.skill, path.join(root, 'my/skills/plan'));
  assert.equal(options.suitesDir, path.join(root, 'my/suites'));
  assert.equal(options.grading, path.join(root, 'my/grading'));
});

for (const flag of ['--skills-dir', '--suites-dir', '--grading-dir']) {
  test(`${flag} requires a value`, async (t) => {
    // Given
    const root = await temporary(t);

    // When
    const act = () => argumentsFor(['plan', '--model', 'm', flag], root);

    // Then
    assert.throws(act, new RegExp(`option .${flag} <dir>. argument missing`));
  });
}

for (const flag of ['--case', '--skill', '--reasoning', '--skills-dir']) {
  for (const value of ['', '   ', '\t\n']) {
    test(`${flag} rejects the blank value ${JSON.stringify(value)}`, async (t) => {
      // Given
      const root = await temporary(t);

      // When
      const act = () =>
        argumentsFor(['plan', '--model', 'm', flag, value], root);

      // Then
      assert.throws(act, /Value is missing/);
    });
  }
}

test('flag values are trimmed', async (t) => {
  // Given
  const root = await temporary(t);

  // When
  const options = argumentsFor(
    ['plan', '--model', '  m  ', '--case', ' c '],
    root,
  );

  // Then
  assert.equal(options.model, 'm');
  assert.equal(options.case, 'c');
});

test('suite config cannot set paths', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'evals/skills/plan/config.yml', 'paths:\n  skills: x\n');

  // When
  const act = () => argumentsFor(['plan', '--model', 'm'], root);

  // Then
  assert.throws(act, /must contain only execution mappings/);
});

test('main scaffolds a case in the suites directory given by flag', async (t) => {
  // Given
  const root = await temporary(t);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});

  t.onTestFinished(() => log.mockRestore());
  await fs.mkdir(path.join(root, 'suites', 'plan'), { recursive: true });

  // When
  await main(['plan', '--case', 'x', '--create', '--suites-dir', 'suites'], {
    cwd: root,
  });

  // Then
  assert.ok(
    (await fs.stat(path.join(root, 'suites/plan/cases/x/prompt.md'))).isFile(),
  );
  assert.match(log.mock.calls[1][0], /then run: skills-evals plan --case x/);
});

test('main reads the config file from the project directory', async (t) => {
  // Given
  const root = await temporary(t);

  await put(root, 'skills-evals.config.yml', 'execution:\n  agent: unknown\n');

  // When
  const act = main(['plan'], { cwd: root });

  // Then
  await assert.rejects(act, /Unknown execution\.agent/);
});

test('main scaffolds a case without calling the agent', async (t) => {
  // Given
  const root = await temporary(t);

  await fs.mkdir(path.join(root, 'evals', 'skills', 'plan'), {
    recursive: true,
  });
  const calls: TransportCall[] = [];
  const transport = fakeTransport({}, calls);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});

  t.onTestFinished(() => log.mockRestore());

  // When
  await main(['plan', '--case', 'x', '--create'], {
    cwd: root,
    transport,
  });

  // Then
  const directory = path.join(root, 'evals', 'skills', 'plan', 'cases', 'x');

  assert.ok((await fs.stat(path.join(directory, 'prompt.md'))).isFile());
  assert.ok((await fs.stat(path.join(directory, 'expected.md'))).isFile());
  assert.ok((await fs.stat(path.join(directory, 'fixtures'))).isDirectory());
  assert.equal(calls.length, 0);
});

test('main fails when the scaffolded case already exists', async (t) => {
  // Given
  const root = await temporary(t);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});

  t.onTestFinished(() => log.mockRestore());
  await put(root, 'evals/skills/plan/cases/x/prompt.md', 'Keep');

  // When
  const act = main(['plan', '--case', 'x', '--create'], { cwd: root });

  // Then
  await assert.rejects(act, /already exists/);
  assert.equal(
    await fs.readFile(
      path.join(root, 'evals/skills/plan/cases/x/prompt.md'),
      'utf8',
    ),
    'Keep',
  );
});

for (const args of [
  [],
  ['plan'],
  ['../unsafe', '--model', 'x'],
  ['plan', '--model'],
  ['plan', '--model', '--help'],
  ['--unknown'],
  ['--self-test'],
  ['plan', '--self-test'],
]) {
  test(`arguments reject ${args.join(' ') || 'empty'}`, async (t) => {
    // Given
    const root = await temporary(t);

    // When
    const act = () => argumentsFor(args, root);

    // Then
    assert.throws(act);
  });
}

test('CLI exposes help, rejects removed self-test and missing model', () => {
  for (const args of [['--help'], ['--self-test'], []]) {
    // When
    const result = spawnSync(
      process.execPath,
      ['--experimental-strip-types', path.join(EVALS, 'src/bin.ts'), ...args],
      { encoding: 'utf8' },
    );

    // Then
    assert.equal(result.status, args[0] === '--help' ? 0 : 2);

    if (args[0] === '--help') {
      assert.ok(!result.stdout.includes('--self-test'));
      assert.match(result.stdout, /--skill <dir>/);
      assert.match(result.stdout, /--no-skill/);
      assert.match(result.stdout, /--no-checks/);
      assert.match(result.stdout, /--config <file>/);
    }
  }
});

async function environment(t: import('vitest').TestContext) {
  const root = await temporary(t);
  const bin = await fakeCodex(root);
  const oldPath = process.env.PATH;
  const oldHome = process.env.CODEX_HOME;
  const oldExit = process.exitCode;

  t.onTestFinished(() => {
    process.env.PATH = oldPath;

    if (oldHome === undefined) {
      delete process.env.CODEX_HOME;
    } else {
      process.env.CODEX_HOME = oldHome;
    }

    process.exitCode = oldExit;
  });
  process.env.PATH = `${bin}:${oldPath}`;
  process.env.CODEX_HOME = path.join(root, 'synthetic-auth');
  await put(root, 'skill/SKILL.md', '# Synthetic');

  for (const id of ['z-last', 'a-first']) {
    await put(
      root,
      `evals/skills/synthetic/cases/${id}/fixtures/document.md`,
      'Old',
    );
    await put(root, `evals/skills/synthetic/cases/${id}/prompt.md`, 'Improve');
    await put(
      root,
      `evals/skills/synthetic/cases/${id}/expected.md`,
      '- [accurate] Accurate',
    );
  }

  return {
    root,
    bin,
    suite: path.join(root, 'evals/skills/synthetic'),
    args: ['synthetic', '--model', 'fake', '--skill', path.join(root, 'skill')],
    deps: { cwd: root, transport: fakeTransport() },
  };
}

test('main help does not require a suite', async () => {
  // When
  const result = await main(['--help']);

  // Then
  assert.equal(result, undefined);
});

test('orchestrator with no-checks never runs the suite checks', async (t) => {
  // Given
  const { args, deps, suite } = await environment(t);

  await put(
    suite,
    'checks.ts',
    "export function checkCase() { throw new Error('checks ran'); }",
  );

  // When
  const result = await main(
    [...args, '--no-checks', '--case', 'a-first'],
    deps,
  );
  const saved = await readJSON(path.join(result!.directory, 'results.json'));

  // Then
  assert.equal(saved.settings.checks_mode, 'skipped');
  assert.deepEqual(saved.cases[0].checks, { status: 'skipped', failures: [] });
  assert.equal(saved.cases[0].harness_error, undefined);
});

test('orchestrator with no-checks never loads the suite checks module', async (t) => {
  // Given
  const { args, deps, suite } = await environment(t);

  await put(suite, 'checks.ts', "throw new Error('checks loaded');");

  // When
  const result = await main(
    [...args, '--no-checks', '--case', 'a-first'],
    deps,
  );

  // Then
  assert.equal(result!.results.settings.checks_mode, 'skipped');
  assert.deepEqual(result!.results.cases[0].checks, {
    status: 'skipped',
    failures: [],
  });
});

test('orchestrator runs sorted cases and archives exact inputs without credentials', async (t) => {
  // Given
  const { args, deps } = await environment(t);
  const calls: TransportCall[] = [];

  await put(process.env.CODEX_HOME!, 'auth.json', 'SYNTHETIC AUTH');

  deps.transport = fakeTransport({}, calls);

  // When
  const result = await main(args, deps);
  const saved = await readJSON(path.join(result!.directory, 'results.json'));

  // Then
  assert.deepEqual(
    result!.results.cases.map((c) => c.case),
    ['a-first', 'z-last'],
  );

  assert.equal(result!.results.format_version, 3);
  assert.ok(result!.results.skill_hash);
  assert.equal(saved.cases.length, 2);

  assert.ok(saved.skill_hash);
  assert.ok(saved.inputs_hash);
  assert.ok(saved.harness_git);
  assert.match(
    saved.harness_version,
    /^@laskaridis\/skills-evals@\d+\.\d+\.\d+/,
  );

  await assert.rejects(fs.access(path.join(result!.directory, 'inputs')));
});

test('orchestrator compares baseline and single selection calibrates only the selected case controls', async (t) => {
  // Given
  const { args, deps, suite } = await environment(t);

  await put(
    suite,
    'checks.ts',
    "export const checkCase = () => ({status:'pass',failures:[]});",
  );
  await put(suite, 'README.md', 'Suite');
  await putControl(suite, 'a-first');

  const baseline = await main(args, deps);

  // When
  const result = await main(
    [
      ...args,
      '--case',
      'a-first',
      '--compare',
      path.join(baseline!.directory, 'results.json'),
      '--calibrate',
    ],
    deps,
  );

  // Then
  assert.equal(result!.results.cases.length, 1);
  assert.equal(result!.results.cases[0].checks.status, 'pass');

  assert.equal(result!.results.calibration!.status, 'pass');
  assert.equal(result!.results.calibration!.controls![0].case, 'a-first');

  assert.deepEqual(result!.results.comparison!.excluded_cases, [
    'synthetic/z-last',
  ]);

  assert.ok(result!.results.comparison);

  await assert.rejects(
    fs.access(path.join(result!.directory, 'baseline.json')),
    {
      code: 'ENOENT',
    },
  );
});

test('orchestrator runs a no-skill baseline that a with-skill run can compare against', async (t) => {
  // Given
  const { args, deps } = await environment(t);
  const calls: TransportCall[] = [];

  deps.transport = fakeTransport({}, calls);

  // When
  const baseline = await main(
    ['synthetic', '--model', 'fake', '--no-skill', '--case', 'a-first'],
    deps,
  );
  const compared = await main(
    [
      ...args,
      '--case',
      'a-first',
      '--compare',
      path.join(baseline!.directory, 'results.json'),
    ],
    deps,
  );

  // Then
  assert.equal(baseline!.results.skill_hash, 'none');
  assert.equal(baseline!.results.settings.skill_mode, 'none');
  assert.equal(calls[0].prompt, 'Improve');

  assert.ok(
    compared!.results.comparison!.limitations.some((x) =>
      x.startsWith('With/without-skill comparison'),
    ),
  );
});

test('calibration without module is unavailable and infrastructure failures set exit 2', async (t) => {
  // Given
  const { args, deps } = await environment(t);

  deps.transport = fakeTransport({ failAt: 'agent' });

  // When
  const result = await main([...args, '--calibrate'], deps);

  // Then
  assert.equal(result!.results.calibration!.status, 'unavailable');
  assert.equal(process.exitCode, 2);
});

for (const [name, mutate, extra] of [
  ['unknown case', async () => {}, ['--case', 'unknown']],
  [
    'invalid hook',
    (e) => put(e.suite, 'checks.ts', 'export const wrong=1;'),
    [],
  ],
  ['nonregular hook', (e) => fs.mkdir(path.join(e.suite, 'checks.ts')), []],
  [
    'bad control',
    (e) =>
      put(e.suite, 'judge-controls/controls.yml', 'version: 1\ncontrols: {}\n'),
    ['--calibrate'],
  ],
  [
    'bad baseline',
    (e) => put(e.root, 'baseline.json', '{"format_version":99,"cases":[]}'),
    ['--compare', 'BASELINE'],
  ],
  [
    'non-directory skill',
    async (e) => {
      await fs.rm(path.join(e.root, 'skill'), { recursive: true });
      await put(e.root, 'skill');
    },
    [],
  ],
  [
    'non-file skill definition',
    async (e) => {
      await fs.unlink(path.join(e.root, 'skill/SKILL.md'));
      await fs.mkdir(path.join(e.root, 'skill/SKILL.md'));
    },
    [],
  ],
  [
    'unavailable codex',
    async (e) => {
      process.env.PATH = e.root;
    },
    [],
  ],
  [
    'failed version',
    async (e) => {
      await put(e.bin, 'codex', '#!/bin/sh\necho failed >&2\nexit 2\n');
      await fs.chmod(path.join(e.bin, 'codex'), 0o755);
    },
    [],
  ],
  [
    'nonregular archival suite file',
    (e) => fs.mkdir(path.join(e.suite, 'README.md')),
    [],
  ],
] as [string, (e: any) => Promise<unknown>, string[]][]) {
  test(`main rejects ${name} before model calls`, async (t) => {
    // Given
    const e = await environment(t);
    let called = false;

    await mutate(e);

    e.deps.transport = async () => {
      called = true;
      throw new Error('must not call');
    };

    const flags = extra.map((x) =>
      x === 'BASELINE' ? path.join(e.root, 'baseline.json') : x,
    );

    // When
    const result = main([...e.args, ...flags], e.deps);

    // Then
    await assert.rejects(result);

    assert.equal(called, false);
  });
}

test('optional suite module propagates non-missing filesystem errors before calls', async (t) => {
  // Given
  const e = await environment(t);
  const lstat = fs.lstat;
  const spy = vi.spyOn(fs, 'lstat').mockImplementation((file, ...args) => {
    if (String(file).endsWith('checks.ts')) {
      return Promise.reject(
        Object.assign(new Error('disk failed'), { code: 'EIO' }),
      );
    }

    return lstat(file, ...args);
  });

  t.onTestFinished(() => spy.mockRestore());

  // When
  const result = main(e.args, e.deps);

  // Then
  await assert.rejects(result, /disk failed/);
});

test('orchestrator falls back to home authentication path without reading real credentials', async (t) => {
  // Given
  const { default: os } = await import('node:os');
  const e = await environment(t);
  const spy = vi
    .spyOn(os, 'homedir')
    .mockReturnValue(path.join(e.root, 'synthetic-home'));

  t.onTestFinished(() => spy.mockRestore());
  delete process.env.CODEX_HOME;

  // When
  const result = await main([...e.args, '--case', 'a-first'], e.deps);

  // Then
  assert.equal(result!.results.cases[0].execution.status, 'ok');
});

test('SIGTERM during the first case cancels the whole suite', async (t) => {
  // Given
  const { args, deps, suite } = await environment(t);
  const calls: TransportCall[] = [];
  const initialInt = process.listenerCount('SIGINT');
  const initialTerm = process.listenerCount('SIGTERM');

  await putControl(suite, 'z-last');
  deps.transport = fakeTransport(
    {
      onCall: ({ stage }) => {
        if (stage === 'agent') {
          process.emit('SIGTERM');
        }
      },
    },
    calls,
  );

  // When
  const result = await main([...args, '--calibrate'], deps);
  const saved = await readJSON(path.join(result!.directory, 'results.json'));

  // Then
  assert.equal(process.exitCode, 130);
  assert.deepEqual(
    calls.map((c) => c.stage),
    ['agent'],
  );
  assert.equal(result!.results.cancelled, true);
  assert.equal(result!.results.calibration, undefined);
  assert.deepEqual(
    saved.cases.map((c: { case: string }) => c.case),
    ['a-first'],
  );
  assert.equal(saved.cancelled, true);
  assert.equal(saved.calibration, undefined);

  await fs.access(path.join(result!.directory, 'a-first/result.json'));
  await fs.access(path.join(result!.directory, 'report.md'));
  await assert.rejects(fs.access(path.join(result!.directory, 'z-last')));

  assert.equal(process.listenerCount('SIGINT'), initialInt);
  assert.equal(process.listenerCount('SIGTERM'), initialTerm);
});
