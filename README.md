# skills-evals

Evaluate an agent skill on repeatable example tasks, inspect what the agent
produced, and judge the result against written expectations. The harness
explicitly invokes the selected skill, so it measures how the skill performs
when used, not whether an agent discovers it.

## Prerequisites

- Node.js 22.21+
- An authenticated `codex` or `claude` agent CLI on `PATH`

**Codex authentication:** the harness ignores personal CLI config and execpolicy
rules and uses a temporary `CODEX_HOME`. File credentials from `$CODEX_HOME/auth.json`
(or `~/.codex/auth.json`) are linked into it; inherited provider environment also
works. Keychain-only credentials may not be available. Credentials are never
archived.

**Claude authentication:** run `claude setup-token` once and export
the resulting token as `CLAUDE_CODE_OAUTH_TOKEN` (or set `ANTHROPIC_API_KEY`).
With a credential in the environment the harness uses a temporary
`CLAUDE_CONFIG_DIR` and loads only the project setting source, so your user
config does not leak into runs. Without one it warns and falls back to your
existing login and real config directory (macOS Keychain logins work), recorded
as `inherited` in `results.json`.

## Install

```sh
npm install --save-dev @laskaridis/skills-evals   # or pnpm add -D / yarn add -D
npx skills-evals --help
```

Or run it without installing: `npx @laskaridis/skills-evals SKILL --model MODEL`.
Install it when your suites have check hooks that import the package.

## Project layout

Run `skills-evals` from your project directory. By default it expects:

```text
skills/<skill>/SKILL.md          # the skill under test
evals/skills/<skill>/            # its evaluation suite
  cases/<case>/
    prompt.md                    # the user's task
    expected.md                  # checklist for the judge, withheld from the agent
    fixtures/                    # files the agent starts with
  checks.ts                      # optional deterministic checks
  judge-controls/                # optional judge calibration controls
  config.yml                     # optional suite execution settings
```

Change the layout with a `paths` block in the project config file or with flags
(see [Configuration file](#configuration-file)).

## Run your first evaluation

```sh
mkdir -p evals/skills/my-skill
npx skills-evals my-skill --case first --create   # scaffold a case, then edit it
npx skills-evals my-skill --model YOUR_MODEL
```

The runner prints `Artifacts:` with the run directory, then the path to
`report.md`. Open it for findings and links to the agent's response, generated
files, and judge evidence.

A live run sends the skill and case evidence to the model service and consumes
your usage: each case makes one agent call and one judge call, and `--calibrate`
adds one judge call per control. Allow several minutes.

See [Add your own case](docs/ADD_CASES.md) for the case format, check hooks and
judge controls.

## Choose what to run

```sh
npx skills-evals plan --model YOUR_MODEL                    # all cases
npx skills-evals plan --model YOUR_MODEL --case ambiguous   # one case
```

Case IDs are directory names under `<suites>/<skill>/cases/`. Cases run
sequentially in sorted order. All case definitions are validated before any
model call, even when one case is selected; unknown IDs and malformed cases fail
early.

| Option                     | What it does                                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--agent AGENT`            | Agent CLI: `codex` or `claude`. Defaults to `codex`. Judge uses the same CLI.                                                                                |
| `--model MODEL`            | Agent model. Required for live runs unless set in a [config file](#configuration-file).                                                                      |
| `--case CASE_ID`           | Run one case instead of all.                                                                                                                                 |
| `--skill DIR`              | Load the skill from `DIR` (must contain `SKILL.md`) instead of `<skills>/<skill>`.                                                                           |
| `--no-skill`               | Baseline run: the skill is neither installed nor invoked. `<skill>` still selects the suite. Cannot be combined with `--skill`.                              |
| `--no-checks`              | Skip the suite's check hook. Each case's checks are `skipped` and the judge still runs; `results.json` records `checks_mode: skipped`.                       |
| `--judge-model MODEL`      | Judge model. Defaults to the agent's model unless a config file sets `judge_model`.                                                                          |
| `--reasoning EFFORT`       | Agent reasoning effort. Defaults to `high`; use a value your model supports.                                                                                 |
| `--judge-reasoning EFFORT` | Judge reasoning effort. Defaults to the agent's unless a config file sets `judge_reasoning`.                                                                 |
| `--compare FILE`           | Compare against an earlier `results.json`. Still runs agent and judge.                                                                                       |
| `--calibrate`              | Also judge the prepared controls in the suite, only those of `--case` when given (see [controls](docs/ADD_CASES.md#check-the-judge-with-controls)).          |
| `--create`                 | With `--case`, scaffold `<suites>/<skill>/cases/<CASE_ID>/` (prompt, checklist, fixtures). Fails if the suite is missing or the case exists; needs no model. |
| `--config FILE`            | Read paths and execution settings from `FILE`, overriding other config files.                                                                                |
| `--skills-dir DIR`         | Directory holding the skills. Defaults to `skills`.                                                                                                          |
| `--suites-dir DIR`         | Directory holding the suites. Defaults to `evals/skills`.                                                                                                    |
| `--grading-dir DIR`        | Directory holding the judge's `rubric.md` and `quality.schema.json`. Defaults to the packaged [grading](grading/) files.                                     |
| `--help`                   | Print syntax.                                                                                                                                                |

Relative paths in flags resolve against the current directory.

### Configuration file

Put settings you repeat in `skills-evals.config.yml` in the project directory.
All keys are optional:

```yaml
paths:
  skills: skills # --skills-dir
  suites: evals/skills # --suites-dir
  grading: evals/grading # --grading-dir
execution:
  agent: claude # --agent
  agent_model: claude-sonnet-5-5 # --model
  agent_reasoning: high # --reasoning
  judge_model: claude-opus-5-5 # --judge-model
  judge_reasoning: high # --judge-reasoning
  skill_dir: ../candidates/plan # --skill
```

Config files, least to most specific:

1. `skills-evals.config.yml` in the project directory: all suites.
2. `<suites>/<skill>/config.yml`: one suite. It may set `execution` only.
3. `--config FILE`: one run.

Each key comes from the most specific source that sets it; CLI flags beat all
files and built-in defaults apply last. A `judge_model` or `judge_reasoning`
set in any config file stays fixed when `--model` or `--reasoning` changes.

Paths in a file (`paths.*`, `skill_dir`) are relative to that file. In the
project file, `skill_dir`'s folder name must match the suite name, since that
file applies to every suite; use `--skill`, `--no-skill` (which ignores
`skill_dir`) or a suite file instead. An empty file or section sets nothing. A
missing project or suite file is fine; a missing `--config` file, unknown keys
and empty values are errors.

Each agent or judge invocation has a fixed ten-minute timeout with no override;
a whole suite can take longer.

### Execution environment

Each case gets a fresh temporary Git repository containing the skill at
`.agents/skills/<skill>/` (`.claude/skills/<skill>/` with `--agent claude`) plus the fixture files; the agent may edit them.
Expectations, judge instructions, and schemas stay outside that repository, and
judges run separately on an evidence bundle. Codex uses a read-only judge
sandbox and a temporary `CODEX_HOME`; Claude uses a restricted judge tool
allowlist (`Read,Grep,Glob`) with `bypassPermissions`, not an OS-level read-only
sandbox. For Claude, the config directory is temporary only when environment
credentials are available; otherwise the existing login and config are inherited.
These restrictions are not a confidentiality guarantee against access outside
the working directory. Temporary workspaces and session state are removed after
the run; archived evidence remains.

## Write a check hook

A suite may have one check hook (`checks.ts`, `checks.mts`, `checks.js` or
`checks.mjs`) exporting `checkCase`. Import the contract and helpers from the
package:

```ts
import {
  snapshot,
  type CheckContext,
  type CheckResult,
} from '@laskaridis/skills-evals';

export async function checkCase({
  workspace,
  initialSnapshot,
}: CheckContext): Promise<CheckResult> {
  const after = await snapshot(workspace);
  const failures = Object.keys(initialSnapshot)
    .filter((file) => after[file] !== initialSnapshot[file])
    .map((file) => `Input modified or deleted: ${file}`);

  return { status: failures.length ? 'fail' : 'pass', failures };
}
```

TypeScript hooks run through Node's built-in type stripping: use erasable syntax
only and `import type` for types. Add `"type": "module"` to your `package.json`.
See [Add deterministic checks](docs/ADD_CASES.md#add-deterministic-checks).

## Read a result

Start with `<suites>/<skill>/artifacts/<run-id>/report.md`. Its case table
answers four separate questions:

| Result          | Meaning                                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Execution       | Did the agent run? `ok`, or `timeout` / `execution_error`.                                                                                 |
| Checks          | Did the optional deterministic validator pass? `not_run` = no validator; `skipped` = `--no-checks`; `error` = the validator itself failed. |
| Judge execution | Did the judge return valid findings? `invalid_response`, `timeout`, `execution_error` are judge problems.                                  |
| Requirements    | Each expectation is `pass`, `fail`, or `ungradable` (evidence missing, unusable, or lost to an execution problem), with evidence.          |

`execution: ok`, `checks: pass`, `judge: ok`, `covers_reservation: fail` means the
experiment ran fine and found a quality problem. A successful judge call does not
mean the agent passed. Read the cited evidence before acting.

Exit codes: **0** means the experiment completed, even if requirements or checks
failed; **2** means an infrastructure or harness failure (timeout, invalid judge
output, thrown validator error, invalid case); **130** means the run was
cancelled by SIGINT or SIGTERM: the current agent stops, no further agent, judge
or calibration calls start, and the partial evidence is archived with
`cancelled: true` in `results.json`. Do not use exit 0 as a quality
gate: there is no aggregate score. One run per case is exploratory; repeat before
trusting marginal changes.

### Evidence

Add `**/artifacts/` to your `.gitignore`. Each run writes:

```text
<suites>/<skill>/artifacts/<run-id>/
  report.md                 # Findings and evidence links
  results.json              # Format-version-3 results for tools/comparison
  <case>/
    result.json
    workspace/              # Final files
    *.manifest.json         # Archived hashes and link metadata (symlinks recorded, not followed)
    agent/                  # Agent invocation evidence
    judge-quality/          # Judge bundle and findings
  calibration/              # When controls run
```

Invocation directories keep `prompt.txt`, `trace.jsonl`, `stderr.txt`,
`final.txt`, and `execution.json`; judge directories add `bundle.json`, the
rubric, schema, and `finding.json`. Start with `final.txt` for a response,
`bundle.json` for what the judge saw, and `stderr.txt` for failures. Results
also retain requested and observed settings, input hashes, and raw usage. Runs
read the skill, cases, grading inputs, and suite hooks from the live sources;
nothing is copied into the run folder. `skill_hash`, `inputs_hash`,
`harness_version` and `harness_git` (the Git state of the project directory)
identify the versions used, so they show whether two runs are comparable, but
the artifacts alone do not replay a run. Editing the skill or cases while a run
is in progress affects that run.

## Compare a change with a baseline

Compare an evaluation against a baseline to find out whether an edit to a skill
made it better or worse, instead of judging from a single run:

```sh
npx skills-evals plan --model YOUR_MODEL \
  --compare evals/skills/plan/artifacts/BASELINE_RUN_ID/results.json

# or evaluate a skill snapshot stored elsewhere, with the same suite and cases
npx skills-evals plan --skill /path/to/candidate/plan --model YOUR_MODEL \
  --compare evals/skills/plan/artifacts/BASELINE_RUN_ID/results.json
```

The comparison (in the report and `results.json`) matches skill, case ID, and
requirement ID, and separately reports pass/fail changes, availability changes,
and added/removed cases and requirements. Requirements are compared only when
both judges succeeded. With `--case`, other baseline cases are excluded rather
than reported as removed. Changes to case inputs, skill contents, harness
version, project Git state or runtime settings can change what is being
measured, so read the limitations alongside the findings. Only version-3
results are accepted.

## Measure the skill's value

Run the same model, cases, checks, and judge without the skill, then compare a
normal run with that baseline:

```sh
npx skills-evals plan --model YOUR_MODEL --no-skill

npx skills-evals plan --model YOUR_MODEL \
  --compare evals/skills/plan/artifacts/NO_SKILL_RUN_ID/results.json
```

The agent receives the unmodified `prompt.md` in a workspace holding only the
fixtures. `results.json` records `skill_mode: none` and `skill_hash: none`, and
the comparison says that it is a with/without-skill comparison.

Before reading a difference as the skill's value, check that:

- **The skill is not installed for your user.** Claude's
  `--setting-sources project` keeps user skills and user-installed plugins out,
  even with an inherited config directory. Codex still discovers skills in
  `$HOME/.agents/skills` despite `--ignore-user-config` and the temporary
  `CODEX_HOME`, so remove the evaluated skill from there first. Skills bundled
  with a CLI stay available in both modes.
- **The case does not depend on the skill.** Prompts are sent as written: a
  case that asks the agent to use the skill's template cannot succeed without
  it. Checks may also test a format only the skill describes, so `checks`
  failures can reflect an unstated contract rather than lower quality.

## Programmatic use

```ts
import { main } from '@laskaridis/skills-evals';

const run = await main(['plan', '--model', 'MODEL'], {
  cwd: '/path/to/project',
});
```

`main` takes the CLI arguments and returns `{ directory, results }`. It sets
`process.exitCode` like the CLI. Pass `transport` to replace the agent CLI
process, for example in offline tests.

## Develop

```sh
pnpm install --frozen-lockfile
pnpm fix                           # apply lint and format fixes
pnpm check                         # verify exactly as CI does: lint, deps, format, types, tests (100% coverage), build, package
pnpm eval SKILL --model MODEL      # run the CLI from source (cwd is this package)
```

Offline checks need no credentials. Live evaluations are always manual.

## Next steps

- [Add your own case](docs/ADD_CASES.md): cases, expectation checklists, check hooks and judge controls.
- [Troubleshoot a run](docs/TROUBLESHOOT.md): solutions to common failures.
- [Architecture](docs/ARCHITECTURE.md): how the harness is built.
