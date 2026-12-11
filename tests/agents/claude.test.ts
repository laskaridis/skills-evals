import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { put, temporary } from '../helpers.ts';
import { claude } from '../../src/lib/agents/claude.ts';

const withEnvironment = (
  t: { onTestFinished: (fn: () => void) => void },
  values: Record<string, string | undefined>,
) => {
  const previous = { ...process.env };

  t.onTestFinished(() => {
    for (const key of Object.keys(values)) {
      if (previous[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous[key];
      }
    }
  });

  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
};

const options: any = {
  model: 'm',
  judgeModel: 'jm',
  reasoning: 'low',
  judgeReasoning: 'high',
};

test('claude agent validates reasoning and uses its own skill layout', () => {
  // When
  const invalid = () => claude.validateReasoning('minimal');

  // Then
  assert.throws(invalid, /Invalid --reasoning for claude/);
  assert.doesNotThrow(() => claude.validateReasoning('xhigh'));
  assert.equal(claude.skillDir, '.claude/skills');
  assert.equal(claude.skillPrompt('plan', 'Task'), '/plan\n\nTask');
});

test('claude CLI preflight names the missing agent', async (t) => {
  // Given
  const root = await temporary(t);
  const oldPath = process.env.PATH;

  t.onTestFinished(() => {
    process.env.PATH = oldPath;
  });
  process.env.PATH = path.join(root, 'empty');
  await fs.mkdir(path.join(root, 'empty'));

  // When
  const act = () => claude.version();

  // Then
  assert.throws(act, /Claude CLI unavailable/);
});

test('claude agent without credentials inherits the login and warns', async (t) => {
  // Given
  withEnvironment(t, {
    CLAUDE_CODE_OAUTH_TOKEN: undefined,
    ANTHROPIC_API_KEY: undefined,
  });
  const warnings: unknown[] = [];
  const original = console.warn;

  console.warn = (...message: unknown[]) => warnings.push(message);
  t.onTestFinished(() => {
    console.warn = original;
  });

  // When
  await claude.prepareRuntime('runtime');
  const settings = claude.settings();
  const { args, env } = await claude.args(options, 'runtime', '.', {});

  // Then
  assert.equal(warnings.length, 1);
  assert.equal(settings.runtime_home, 'real config directory');
  assert.equal(env.CLAUDE_CONFIG_DIR, process.env.CLAUDE_CONFIG_DIR);
  assert.ok(args.includes('m'));
  assert.ok(!args.includes('--tools'));
});

test('claude agent with an API key isolates its config and supports judge schemas', async (t) => {
  // Given
  withEnvironment(t, {
    CLAUDE_CODE_OAUTH_TOKEN: undefined,
    ANTHROPIC_API_KEY: 'present',
  });
  const root = await temporary(t);

  await put(root, 'schema.json', '{"type":"object"}\n');

  // When
  await claude.prepareRuntime('runtime');
  const settings = claude.settings();
  const { args, env } = await claude.args(options, 'runtime', '.', {
    judge: true,
    schema: path.join(root, 'schema.json'),
  });

  // Then
  assert.match(String(settings.runtime_home), /temporary CLAUDE_CONFIG_DIR/);
  assert.equal(env.CLAUDE_CONFIG_DIR, 'runtime');
  assert.ok(args.includes('jm'));
  assert.ok(args.includes('Read,Grep,Glob'));
  assert.ok(args.includes('{"type":"object"}'));
});

test('claude agent reports observed settings from the init event', async () => {
  // Given
  const init = { model: 'm', permissionMode: 'bypassPermissions' };

  // When
  const observed = await claude.observedSettings('runtime', { init } as any);
  const missing = await claude.observedSettings('runtime', {} as any);

  // Then
  assert.deepEqual(observed, {
    model: 'm',
    reasoning: null,
    sandbox: null,
    approval_policy: 'bypassPermissions',
  });
  assert.equal(missing, null);
  assert.match(claude.settingsNote(observed), /init event/);
  assert.match(claude.settingsNote(missing), /did not emit/);
});

test('claude observed settings default absent init fields to null', async () => {
  // When
  const observed = await claude.observedSettings('runtime', {
    init: {},
  } as any);

  // Then
  assert.deepEqual(observed, {
    model: null,
    reasoning: null,
    sandbox: null,
    approval_policy: null,
  });
});
