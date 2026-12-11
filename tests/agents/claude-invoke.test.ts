import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fakeClaude } from '../fake-clis.ts';
import { put, temporary } from '../helpers.ts';
import { invoke } from '../../src/lib/execution.ts';
import { readJSON } from '../../src/lib/utils.ts';

for (const judge of [false, true]) {
  test(`invoke runs claude as ${judge ? 'judge' : 'agent'} and records observed settings`, async (t) => {
    // Given
    const root = await temporary(t);
    const bin = await fakeClaude(root);
    const schema = await put(root, 'schema.json', '{"type":"object"}\n');
    const record = path.join(root, 'args.json');
    const oldPath = process.env.PATH;
    const oldRecord = process.env.FAKE_CLAUDE_ARGS;
    const oldToken = process.env.CLAUDE_CODE_OAUTH_TOKEN;

    t.onTestFinished(() => {
      process.env.PATH = oldPath;

      for (const [key, value] of [
        ['FAKE_CLAUDE_ARGS', oldRecord],
        ['CLAUDE_CODE_OAUTH_TOKEN', oldToken],
      ] as const) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
    });
    process.env.PATH = `${bin}:${oldPath}`;
    process.env.FAKE_CLAUDE_ARGS = record;
    process.env.CLAUDE_CODE_OAUTH_TOKEN = 'placeholder';

    // When
    const result = await invoke(
      {
        agent: 'claude',
        model: 'agent-model',
        judgeModel: 'judge-model',
        reasoning: 'high',
        judgeReasoning: 'low',
      },
      root,
      root,
      path.join(root, 'call'),
      'Task',
      judge ? { judge: true, schema } : {},
    );
    const seen = await readJSON(record);

    // Then
    assert.equal(result.status, 'ok');
    assert.equal(
      result.final_response,
      judge ? '{"findings":[]}' : 'Saved response',
    );
    assert.deepEqual(result.observed_settings, {
      model: 'observed',
      reasoning: null,
      sandbox: null,
      approval_policy: 'bypassPermissions',
    });
    assert.equal(seen.env, root);
    assert.ok(seen.args.includes(judge ? 'judge-model' : 'agent-model'));
    assert.ok(seen.args.includes(judge ? 'low' : 'high'));
    assert.equal(seen.args.includes('--tools'), judge);
    assert.equal(seen.args.includes('--json-schema'), judge);
    assert.ok(seen.args.includes('--setting-sources'));
  });
}
