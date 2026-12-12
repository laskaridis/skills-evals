/**
 * Adapter for the Claude Code CLI, including its stream-json trace format.
 *
 * @module
 */

import * as fs from 'node:fs/promises';
import type { JsonRecord } from '../utils.ts';
import { cliVersion, type Agent } from './agent.ts';
import { parseJsonLines, type Trace } from './trace.ts';

/** The Claude Code CLI adapter. */
export const claude: Agent = {
  name: 'claude',
  binary: 'claude',
  skillDir: '.claude/skills',
  skillPrompt: (skill, prompt) => `/${skill}\n\n${prompt}`,
  validateReasoning(level) {
    if (!CLAUDE_EFFORTS.includes(level)) {
      throw new Error(
        `Invalid --reasoning for claude: ${level}; use ${CLAUDE_EFFORTS.join(', ')}`,
      );
    }
  },
  version: () => cliVersion('Claude', 'claude'),
  async prepareRuntime() {
    if (!_hasCredential()) {
      console.warn(
        'Warning: no CLAUDE_CODE_OAUTH_TOKEN or ANTHROPIC_API_KEY set; using your existing Claude login with its user config inherited. Run `claude setup-token` for an isolated, reproducible run.',
      );
    }
  },
  settings: () => ({
    agent_sandbox:
      'none (temporary workspace, permissions bypassed; tools not OS-sandboxed)',
    judge_sandbox: 'tool allowlist (Read, Grep, Glob)',
    approval_policy: 'bypassPermissions',
    user_config: _hasCredential()
      ? 'ignored (project setting source only)'
      : 'inherited config directory (project setting source only)',
    runtime_home: _hasCredential()
      ? 'temporary CLAUDE_CONFIG_DIR, authenticated from environment'
      : 'real config directory',
  }),
  async args(options, runtime, _directory, { judge = false, schema = null }) {
    const args = [
      '-p',
      '--output-format',
      'stream-json',
      '--verbose',
      '--no-session-persistence',
      // Project source only: the temporary workspace's .claude/skills must
      // stay discoverable, while user settings are excluded.
      '--setting-sources',
      'project',
      '--model',
      judge ? options.judgeModel : options.model,
      '--effort',
      judge ? options.judgeReasoning : options.reasoning,
      '--permission-mode',
      'bypassPermissions',
    ];

    if (judge) {
      args.push('--tools', 'Read,Grep,Glob');
    }

    if (schema) {
      args.push('--json-schema', (await fs.readFile(schema, 'utf8')).trim());
    }

    return {
      args,
      env: _hasCredential()
        ? { ...process.env, CLAUDE_CONFIG_DIR: runtime }
        : { ...process.env },
    };
  },
  parseTrace: _parseClaudeTrace,
  async observedSettings(_runtime, { init }) {
    return init
      ? {
          model: init.model ?? null,
          reasoning: null,
          sandbox: null,
          approval_policy: init.permissionMode ?? null,
        }
      : null;
  },
  settingsNote: (observed) =>
    observed
      ? 'Model and permission mode observed in the stream-json init event; reasoning effort is not reported by the CLI.'
      : 'CLI did not emit an init event; results.settings records the requested settings.',
};

const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

// A credential in the environment lets the harness run with a temporary config
// directory. Without one, the user's own login (e.g. the macOS Keychain) is the
// only way to authenticate, so the config directory has to be inherited.
function _hasCredential() {
  return Boolean(
    process.env.CLAUDE_CODE_OAUTH_TOKEN || process.env.ANTHROPIC_API_KEY,
  );
}

// `--output-format stream-json --verbose` emits a system/init event, assistant
// messages, and one final result event carrying the answer and usage.
function _parseClaudeTrace(raw: string): Trace {
  const { events, parseErrors } = parseJsonLines(raw);
  const init = events.find(
    (event) => event.type === 'system' && event.subtype === 'init',
  );
  const results = events.filter((event) => event.type === 'result');
  const result = results.at(-1);
  let final: string | null = null;

  if (result) {
    final =
      result.structured_output !== undefined &&
      result.structured_output !== null
        ? JSON.stringify(result.structured_output)
        : typeof result.result === 'string'
          ? result.result
          : null;
  }

  return {
    session_id: result?.session_id ?? init?.session_id ?? null,
    completed: Boolean(result),
    usage: results.map((event) => event.usage ?? null),
    usage_note: 'Raw CLI usage from the final result event.',
    errors: results.filter((event) => event.is_error),
    failed: results.some((event) => event.is_error),
    messages: events
      .filter((event) => event.type === 'assistant')
      .map((event) =>
        (event.message?.content ?? [])
          .filter((block: JsonRecord) => block.type === 'text')
          .map((block: JsonRecord) => block.text)
          .join('\n'),
      )
      .filter((text: string) => text),
    parse_errors: parseErrors,
    final,
    init: init
      ? {
          model: init.model ?? null,
          permissionMode: init.permissionMode ?? null,
        }
      : null,
  };
}
