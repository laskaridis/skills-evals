# Evals architecture

The harness runs a skill against fixture cases with an agent CLI (Codex by default,
or Claude via `--agent`), then grades
the outcome with a separate judge invocation of the same CLI. Agent-specific
behaviour (arguments, skill directory and prompt, trace parsing, runtime
isolation) lives in `src/lib/agents/`, one module per agent. It produces a self-contained
artifact directory per run. There is no aggregate score or release gate; one
run per case is exploratory.

## Design principles

- **Generic harness, skill-specific suites.** `src/` knows nothing about any
  skill or project layout; paths come from defaults, config or flags. Suites supply cases, optional deterministic checks and
  optional judge controls.
- **Validate before spending.** Everything that can be checked without a model
  is checked first (preflight), so a typo fails in seconds, not after minutes of model calls.
- **Traceable runs.** Skill, cases, grading inputs, suite hooks, and harness
  code all run from the live sources; nothing is snapshotted. `results.json`
  records `skill_hash`, `inputs_hash` (grading, cases, judge controls, suite files), the
  harness version and the project's Git state, so comparability can be judged, but a run cannot be
  replayed from its artifacts and is not isolated from mid-run edits.
- **Provider-specific isolation.** Agent and judge use separate workspaces.
  Codex uses a temporary `CODEX_HOME`, workspace-write agent sandbox, and
  read-only judge sandbox. Claude uses a temporary config directory only when
  environment credentials are present; its judge has a restricted tool allowlist,
  not an OS-level read-only sandbox.
- **Separate between quality and infrastructure failures.** Requirement failures are results.
  Execution, judge or validator errors are infrastructure failures (exit 2).
- **Evidence over inline prompts.** The judge reads files (rubric, schema,
  bundle) rather than a long prompt.

## Components

Package:

```
src/bin.ts               Executable entry (`skills-evals`)
src/lib/cli.ts           Programmatic entry (`main`)
src/index.ts             Public API for check hooks and programmatic use
src/lib/                 Implementation modules (see "Dependencies")
grading/                 Default judge rubric.md and quality.schema.json
tests/                   Harness tests
```

Project using it (default layout, relative to the directory it runs from):

```
skills-evals.config.yml  Optional: paths and execution settings
skills/<skill>/          The skill under test (SKILL.md)
evals/skills/<skill>/    Its evaluation suite (see "Evaluation suite folder")
```

## Dependencies

Modules in `src/lib/`, grouped by concern:

| Group         | Modules                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------- |
| `cli`         | `cli.ts` (`main`), `suite-run.ts` (runs cases, then calibration)                                               |
| `arguments`   | `arguments.ts`, `program.ts` (flags), `config-layers.ts`, `package.ts`                                         |
| `config`      | `config.ts` (config file parsing)                                                                              |
| `agents`      | `agents.ts` (registry), `agents/agent.ts` (contract), `agents/trace.ts`, `agents/claude.ts`, `agents/codex.ts` |
| `preflight`   | `preflight.ts`                                                                                                 |
| `cases`       | `cases.ts`, `case-fixtures.ts`, `checklist.ts` (`expected.md`)                                                 |
| `controls`    | `controls.ts`, `control-declarations.ts`                                                                       |
| `checks`      | `checks.ts` (hook contract), `run-checks.ts`                                                                   |
| `runCase`     | `run-case.ts`, `case-workspace.ts`                                                                             |
| `execution`   | `execution.ts`, `process-capture.ts`                                                                           |
| `judging`     | `judging.ts`                                                                                                   |
| `calibration` | `calibration.ts`                                                                                               |
| `results`     | `results.ts`, `run-inputs.ts` (hashes)                                                                         |
| `comparison`  | `comparison.ts`, `comparison-limitations.ts`                                                                   |
| `reporting`   | `reporting.ts` (`report.md`, observed settings)                                                                |
| `ui`          | `ui/*.ts` (terminal output)                                                                                    |

Imports between groups. An arrow points from the importer to the imported
group. Dotted arrows are type-only imports. The shared helpers `utils.ts`,
`git.ts` and `workspace.ts` are left out to reduce clutter.

```mermaid
flowchart TD
  cli --> agents & arguments & calibration & cases & checks & comparison
  cli --> controls & preflight & reporting & results & runCase & ui
  cli -.-> execution

  arguments --> agents & config
  arguments -.-> preflight & results & runCase

  config --> agents

  preflight --> agents & cases & checks & controls & results

  runCase --> agents & checks & execution & judging
  runCase -.-> cases

  calibration --> judging
  calibration -.-> cases & controls

  judging --> execution
  judging -.-> cases

  execution --> agents

  controls -.-> cases & judging

  results --> checks & execution
  results -.-> agents & calibration & comparison & runCase

  comparison --> results
  comparison -.-> runCase

  reporting -.-> results

  ui --> reporting
  ui -.-> calibration & comparison & execution & judging & results & runCase
```

## Execution flow

```
CLI args + config      flag > --config > suite config.yml > skills-evals.config.yml > default
  │
  ▼
 [1] Preflight          see preflight.ts
  │
  ▼
 [2] Hash inputs        load cases from the live suite · skill/inputs hashes · provider-specific runtime
  ▼
 [3] For each case (sequential)
  │
  │   workspace = temp dir
  │     ├─ .agents/skills/<name>/   (copy of the skill; .claude/skills/ for claude)
  │     └─ fixtures/*                (git init, snapshot)
  │
  │   Agent            prompt = "$skill …" + prompt.md          (workspace-write)
  │        ▼
  │   Deterministic checks (optional)
  │        ▼
  │   Quality judge (optional) temp workspace: bundle.json + rubric.md + schema.json (provider-specific restrictions)
  │        ▼
  │   result.json, workspace archive, delete temp workspace
  │
  ▼
 [4] Calibration        --calibrate: judge controls
  ▼
 [5] Persist            results.json · report.md · baseline comparison (--compare)
                       exit 2 if infrastructureFailure()
```

With `--no-skill` the skill is neither copied nor invoked: the workspace holds
only fixtures and the prompt is `prompt.md` alone (`skill_mode: none`).
With `--no-checks` the suite's `checkCase` is not invoked: each case's checks
are `skipped` and the judge receives that status (`checks_mode: skipped`).

`results.json` and `report.md` are rewritten after every case, so an
interrupted run still leaves partial results. Suite checks and calibration
controls run from the live sources; the run folder holds no copy of them.

## Evaluation suite folder: `<suites>/<skill>/`

`<suites>` is `evals/skills` by default. A suite is named after the skill it evaluates (example `evals/skills/plan/` for `skills/plan/`). The harness discovers everything by convention. Every evaluation suite needs at least one case defined as `cases/<id>/` and the following files included for each case: `prompt.md`, `expected.md` and `fixtures/`.

```
evals/skills/<skill>/
  README.md              Optional: Human guide to the suite.
  config.yml             Optional: Execution settings for this suite (see README).
  cases/<id>/            Required: At least one case.
    prompt.md            Required: The user request sent to the skill.
    expected.md          Required: Requirements the quality judge grades.
    fixtures/            Required: Files the agent starts with, copied into a temp git repo.
  checks.ts              Optional: Deterministic checks (or checks.mts/.js/.mjs)
  judge-controls/        Optional: Controls asserting judge effectiveness (enabled using "--calibrate").
    controls.yml         Control IDs, their case, description and expected verdicts.
    fixtures/<control>/  final-message.md plus optional skill-output-files/.
  artifacts/<runId>/     Evaluation outputs.
```

| Artifact             | Purpose and conventions                                                                                                                                                                                                                                                                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cases/<id>/`        | One scenario; `<id>` is the name passed to `--case`. Safe names only. No `.git`, symlinks or non-regular files.                                                                                                                                                                                                                                                            |
| `prompt.md`          | The user request. The harness prepends the explicit `$<skill>` invocation. Write it as a real request; do not mention the checklist.                                                                                                                                                                                                                                       |
| `expected.md`        | Requirements the quality judge grades: one `- [id] text` each, indented lines continue it. IDs are stable and unique, since results and `--compare` key on them.                                                                                                                                                                                                           |
| `fixtures/`          | Starting workspace, copied as-is and committed in a temp git repo. Mirror the layout the skill expects (e.g. `specs/…`). Fixture edits are allowed unless a suite-specific validator rejects them. Use `.gitkeep` for an empty fixtures directory.                                                                                                                         |
| `checks.ts`          | Optional deterministic checks (output files, schema, protected inputs). Export `checkCase`, which receives `{caseId, workspace, initialSnapshot, finalResponse}` and returns `{status: pass \| fail, failures[]}`. The result goes to the judge as evidence. May be `checks.mts`, `checks.js` or `checks.mjs` instead; at most one per suite.                              |
| `judge-controls/`    | Optional known good and bad controls for `--calibrate`. `controls.yml` declares each control (`case`, `description`, `default` and `expect` verdicts); `fixtures/<control>/` holds its `final-message.md` and optional `skill-output-files/`. Include flawed outputs that look plausible. See [Check the judge with controls](ADD_CASES.md#check-the-judge-with-controls). |
| `artifacts/<runId>/` | Output of one run; see [Evaluation artifacts](#evaluation-artifacts). Never edit or commit.                                                                                                                                                                                                                                                                                |

## Evaluation artifacts

Everything is under `<suites>/<skill>/artifacts/<runId>/`.

```
results.json  report.md
<case>/
  result.json
  workspace*
  agent/         prompt.txt trace.jsonl stderr.txt final.txt execution.json
  judge-quality/   bundle.json + run files
calibration/<control>/
```

`results.json` records `skill_hash`, `inputs_hash`, the requested
settings and the settings observed by the CLI. `--compare` uses these to report
which differences limit the comparison.

### Case statuses

Each `CaseResult` has independent channels:

| Channel          | Values                                                            |
| ---------------- | ----------------------------------------------------------------- |
| `execution`      | `ok`, `timeout`, `execution_error`, `not_run`                     |
| `checks`         | `pass`, `fail`, `error`, `not_run`, `skipped`                     |
| `judge`          | `ok`, `invalid_response`, `timeout`, `execution_error`, `not_run` |
| `judge.verdicts` | `pass`, `fail`, `ungradable` (with evidence)                      |

If the agent or judge fails, there are no verdicts, so neither is ever counted
as a quality failure.
