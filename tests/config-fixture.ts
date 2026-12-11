/** Shared project config used by the argument tests. */

/** A project config that sets the agent, model, reasoning and skill directory. */
export const CONFIG = [
  'execution:',
  '  agent: claude',
  '  agent_model: config-model',
  '  agent_reasoning: low',
  '  skill_dir: candidate/plan',
].join('\n');
