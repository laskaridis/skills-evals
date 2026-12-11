/**
 * Registry of supported agent CLIs, looked up by name.
 *
 * @module
 */

import type { Agent, AgentName } from './agents/agent.ts';
import { claude } from './agents/claude.ts';
import { codex } from './agents/codex.ts';

/** Supported agents that can run a skill or act as judge. */
export type { AgentName };

/** Every supported agent name, in display order. */
export const AGENT_NAMES: AgentName[] = ['codex', 'claude'];

/** Agent used when none is requested. */
export const DEFAULT_AGENT: AgentName = 'codex';

/**
 * Returns the adapter for `name`.
 *
 * @throws When `name` is not a supported agent (possible with unchecked input).
 */
export function getAgent(name: AgentName = DEFAULT_AGENT): Agent {
  const agent = AGENTS[name];

  if (!agent) {
    throw new Error(`Unknown agent: ${name}; use ${AGENT_NAMES.join(', ')}`);
  }

  return agent;
}

const AGENTS: Record<AgentName, Agent> = { codex, claude };
