/**
 * Adapter for the Codex CLI and parser for its `exec --json` trace.
 *
 * @module
 */

import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { files } from '../utils.ts';
import { cliVersion, type Agent } from './agent.ts';
import { parseJsonLines, type Trace } from './trace.ts';

/** The Codex CLI adapter. */
export const codex: Agent = {
  name: 'codex',
  binary: 'codex',
  skillDir: '.agents/skills',
  skillPrompt: (skill, prompt) =>
    `$${skill}\nUse the selected local .agents/skills/${skill}/SKILL.md skill explicitly.\n\n${prompt}`,
  validateReasoning() {},
  version: () => cliVersion('Codex', 'codex'),
  async prepareRuntime(runtime) {
    const auth = path.join(
      process.env.CODEX_HOME || path.join(os.homedir(), '.codex'),
      'auth.json',
    );

    try {
      await fs.access(auth);
      await fs.symlink(auth, path.join(runtime, 'auth.json'));
    } catch {
      /* inherited provider environment may authenticate instead */
    }
  },
  settings: () => ({
    agent_sandbox: 'workspace-write',
    judge_sandbox: 'read-only',
    approval_policy: 'never',
    user_config: 'ignored',
    runtime_home: 'temporary, with existing file authentication linked',
  }),
  async args(options, runtime, directory, { judge = false, schema = null }) {
    const args = [
      'exec',
      '--json',
      '--ignore-user-config',
      '--ignore-rules',
      '--model',
      judge ? options.judgeModel : options.model,
      '-c',
      `model_reasoning_effort=${JSON.stringify(judge ? options.judgeReasoning : options.reasoning)}`,
      '-c',
      `sandbox_mode=${JSON.stringify(judge ? 'read-only' : 'workspace-write')}`,
      '-c',
      'approval_policy="never"',
      '-o',
      path.join(directory, 'final.txt'),
    ];

    if (schema) {
      args.push('--output-schema', schema);
    }

    args.push('-');
    return { args, env: { ...process.env, CODEX_HOME: runtime } };
  },
  parseTrace: _parseCodexTrace,
  async observedSettings(runtime, trace) {
    try {
      const sessions = path.join(runtime, 'sessions');
      const sessionFile = (await files(sessions)).find(
        (file) =>
          file.endsWith('.jsonl') &&
          trace.session_id &&
          file.includes(String(trace.session_id)),
      );

      if (!sessionFile) {
        return null;
      }

      const context = (
        await fs.readFile(path.join(sessions, sessionFile), 'utf8')
      )
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
        .filter((event) => event.type === 'turn_context')
        .at(-1)?.payload;

      return context
        ? {
            model: context.model ?? null,
            reasoning: context.effort ?? null,
            sandbox: context.sandbox_policy ?? null,
            approval_policy: context.approval_policy ?? null,
          }
        : null;
    } catch {
      /* Session-context availability varies by CLI; preserve the requested settings in results.settings regardless. */
      return null;
    }
  },
  settingsNote: (observed) =>
    observed
      ? 'Observed in the persisted CLI turn_context.'
      : 'CLI did not expose a readable turn_context; results.settings records the requested settings.',
};

function _parseCodexTrace(raw: string): Trace {
  const { events, parseErrors } = parseJsonLines(raw);

  return {
    session_id:
      events.find((event) => event.type === 'thread.started')?.thread_id ??
      null,
    completed: events.some((event) => event.type === 'turn.completed'),
    usage: events
      .filter((event) => event.type === 'turn.completed')
      .map((event) => event.usage ?? null),
    usage_note:
      'Raw CLI usage; resumed sessions may report cumulative thread totals. Do not sum across turns.',
    errors: events.filter((event) =>
      ['error', 'turn.failed'].includes(event.type),
    ),
    failed: events.some((event) => event.type === 'turn.failed'),
    messages: events
      .filter(
        (event) =>
          event.type === 'item.completed' &&
          event.item?.type === 'agent_message',
      )
      .map((event) => event.item.text),
    parse_errors: parseErrors,
  };
}
