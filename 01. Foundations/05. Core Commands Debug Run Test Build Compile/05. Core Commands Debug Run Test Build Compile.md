# Core dbt Commands: debug, compile, run, test, and build

Daily dbt work revolves around five core commands: `debug`, `compile`, `run`, `test`, and `build`. Each command drives a specific slice of the dbt execution lifecycle, from checking Databricks connectivity to orchestrating models, seeds, snapshots, and tests in dependency order.

## Overview of the Five Core Commands

| Command | Primary Purpose | Reads `profiles.yml` | Writes `target/` SQL | Executes on Databricks |
| :--- | :--- | :--- | :--- | :--- |
| `dbt debug` | Validate setup, auth, and connection | Yes | No | Connectivity check only |
| `dbt compile` | Parse DAG, render Jinja, inspect SQL | Yes | `target/compiled/` | No (read-only unless introspective macros run) |
| `dbt run` | Create or update SQL/Python models | Yes | `target/compiled/` and `target/run/` | Yes (DDL/DML writes) |
| `dbt test` | Run data quality and unit tests | Yes | `target/compiled/` and `target/run/` | Yes (read-only unless `--store-failures`) |
| `dbt build` | Interleave seeds, models, snapshots, and tests in DAG order | Yes | `target/compiled/` and `target/run/` | Yes (writes + tests + halts downstream on failure) |

> [!Tip]
> **Remember the `build` formula**: Think of `dbt build` as `seed + run + snapshot + test` executed node by node in strict DAG order. It is the preferred command for both local feature checks and production runs.

## 1. `dbt debug`: Verify Setup and Connectivity

`dbt debug` validates your environment before you try to compile or execute anything. It checks:

- Valid `profiles.yml` and `dbt_project.yml` syntax and matching profile names
- System environment (OS, dbt distribution and version, Git availability for `dbt deps`)
- Warehouse connection, OAuth/token authentication, and target SQL Warehouse reachability

```bash
# Default environment + connection check
dbt debug

# Check a specific target and explicit profiles folder
dbt debug --target prod --profiles-dir ./ci_profiles

# Only verify the warehouse connection (useful inside IDEs or platform CLI)
dbt debug --connection
```

> [!Important]
> **Do not confuse `dbt debug` with `--debug`**: `dbt debug` is a subcommand that checks your setup and warehouse connection. The global flag `--debug` (or `-d`), such as `dbt -d run`, turns on verbose debug-level logging for any command.

## 2. `dbt compile`: Render SQL Without Building Objects

`dbt compile` parses the project, constructs the DAG, evaluates Jinja macros, resolves `ref()` and `source()` into three-level Unity Catalog identifiers, and writes pure rendered `SELECT` statements into `target/compiled/`.

Use `dbt compile` to:
- Inspect generated SQL before spending Databricks SQL Warehouse compute
- Debug complex Jinja loops, macros, or `is_incremental()` branches
- Catch broken references, circular dependencies, or YAML typos early

```bash
# Render SQL for the whole project into target/compiled/
dbt compile

# Compile only one model for the prod target
dbt compile --select fct_orders --target prod

# Check exact rendered output right in your terminal (dbt v2 static analysis modes)
dbt compile --static-analysis off        # Jinja rendering only (mimics dbt v1)
dbt compile --static-analysis baseline   # Deployment default; findings are warnings
dbt compile --static-analysis strict     # Strongest local column/type validation (dev)
```

In **dbt v2 (Rust)**, `compile --static-analysis strict` validates Databricks SQL syntax, column names, and data types locally before any query hits your warehouse.

## 3. `dbt run`: Materialize Models in Databricks

`dbt run` executes the full compilation pipeline, wraps each rendered `SELECT` inside its Databricks DDL or DML materialization wrapper (`CREATE OR REPLACE VIEW`, `CREATE OR REPLACE TABLE ... USING DELTA`, `MERGE INTO`, and so on), saves executable scripts in `target/run/`, and runs them in parallel DAG order up to `threads`.

Use `dbt run` when you specifically want to build models without executing tests, seeds, or snapshots (for instance, while iterating rapidly on SQL logic during development).

```bash
# Run every model in the project
dbt run

# Run one model and its upstream parents
dbt run --select +fct_orders

# Rebuild an incremental model from scratch (drops/replaces target table)
dbt run --select fct_orders --full-refresh

# Fast dry-run using LIMIT 0 inputs to test schema/DDL cheaply
dbt run --select fct_orders --empty

# Preview resulting schema/DDL with full parallelism
dbt run --threads 8 --target dev
```

Notice what `dbt run` does **not** do: it skips `seeds/`, `snapshots/`, and `tests/`. If an upstream model writes bad data, `dbt run` continues building downstream models blindly.

## 4. `dbt test`: Validate Data Quality and Logic

`dbt test` runs two categories of tests:

- **Data tests** (generic YAML tests like `unique`, `not_null`, `accepted_values`, `relationships`, plus singular custom SQL files in `tests/`): Compile into `SELECT` queries returning *bad* rows. Zero returned rows means **pass**; one or more returned rows means **fail** (or **warn**, depending on severity).
- **Unit tests**: Verify transformation logic against small static input fixtures without scanning production warehouse tables.

```bash
# Run every data and unit test in the project
dbt test

# Test only one model (includes indirect tests touching that model)
dbt test --select fct_orders

# Run only unit tests or only data tests
dbt test --select test_type:unit
dbt test --select test_type:data

# Persist failing rows to a Databricks table for fast debugging
dbt test --select fct_orders --store-failures

# dbt v2 only: batch compatible unique and not_null tests into one query per type
dbt test --batch-tests
```

## 5. `dbt build`: The End-to-End Orchestration Command

`dbt build` combines `seed`, `run`, `snapshot`, and `test` into a single DAG-aware execution. Rather than building every model first and testing everything at the end, `dbt build` tests each node *immediately* after materializing it.

```text
stg_orders (run) -> stg_orders (test PASS) -> int_orders (run) -> int_orders (test FAIL) -> fct_orders (SKIPPED)
```

### Why `dbt build` Wins in Production

- **Circuit breaker for bad data**: If an upstream model or its test fails, dbt skips downstream dependent models automatically so corrupted data never overwrites Gold marts. (You can opt out per model with `on_error: continue` in dbt v1.12+.)
- **Project governance checks (dbt v1.12+)**: Runs SQL checks against the dbt Information Schema (such as requiring model descriptions) before compiling or materializing anything. Pass `--skip-checks` to bypass when debugging.
- **Safe `--full-refresh` for snapshots (dbt v2.0+)**: Running `dbt build --full-refresh` rebuilds models and seeds while **ignoring** snapshots so historical SCD Type 2 tables are never wiped accidentally.

```bash
# Standard production pipeline command
dbt build --target prod

# Build one mart model, its tests, and all upstream dependencies
dbt build --select +fct_orders

# Stop the entire run immediately on the very first error
dbt build --fail-fast

# Bypass Information Schema checks during quick local iteration
dbt build --select fct_orders --skip-checks

# dbt v2: batch compatible tests inside build
dbt build --batch-tests
```

## Mastering Node Selection Syntax

Most daily commands (`compile`, `run`, `test`, `build`, `list`) share the exact same `--select` (`-s`) and `--exclude` grammar. Controlling graph operators prevents accidentally rebuilding hundreds of tables when editing a single model.

### Graph Operators and Selectors

| Expression | Meaning | Example |
| :--- | :--- | :--- |
| `model_name` | Exactly that node (plus attached tests in `build`/`test`) | `--select fct_orders` |
| `+model_name` | Node and **all upstream** parents | `--select +fct_orders` |
| `model_name+` | Node and **all downstream** children | `--select stg_orders+` |
| `+model_name+` | Full lineage slice (upstream and downstream) | `--select +int_orders+` |
| `1+model_name+2` | Bounded depth (1 layer up, 2 layers down) | `--select 1+int_orders+2` |
| `@model_name` | Node, all descendants, and all ancestors of those descendants | `--select @int_orders` |
| `path:dir/` | All nodes inside a directory | `--select path:models/marts/finance` |
| `tag:name` | All nodes carrying a tag | `--select tag:daily` |
| `source:name+` | A source and everything built downstream from it | `--select source:stripe+` |
| `config.materialized:table` | Nodes matching a configuration value | `--select config.materialized:incremental` |
| `state:modified+` | Nodes changed compared to `--state` manifest, plus downstream | `--select state:modified+ --state ./prod_artifacts` |
| `result:error+` | Nodes that failed in the previous run, plus downstream | `--select result:error+ --state ./target` |

### Unions (OR) vs Intersections (AND)

- **Space = Union (OR)**: `--select tag:finance tag:marketing` selects nodes tagged *either* `finance` *or* `marketing`.
- **Comma = Intersection (AND)**: `--select path:models/marts,tag:daily` selects only nodes that are *both* inside `models/marts` *and* tagged `daily`.
- **Exclude**: `--exclude tag:slow` removes matching nodes after selection.

```bash
# Always preview selections safely with dbt list (alias: dbt ls) before running
dbt ls --select path:models/marts,tag:daily --exclude tag:slow
```

## High-Leverage Development and CI Flags

| Flag | Purpose | Typical Use |
| :--- | :--- | :--- |
| `--target` (`-t`) | Override default target in `profiles.yml` | `--target prod` |
| `--select` (`-s`) | Pick specific nodes/selectors to execute | `--select +fct_orders` |
| `--exclude` | Remove specific nodes from selection | `--exclude tag:wip` |
| `--full-refresh` | Rebuild incremental models and seeds from scratch | Backfills or schema resets |
| `--empty` | Limit source/ref inputs to zero rows | Cheap DDL and schema smoke tests |
| `--state` | Path to a reference `manifest.json` / artifacts folder | Slim CI and state comparisons |
| `--defer` | Resolve unselected `ref()` calls to `--state` (prod) tables | Dev/CI without rebuilding upstream |
| `--favor-state` | Prefer `--state` prod objects over stale local dev copies | Clean PR checks |
| `--fail-fast` (`-x`) | Exit immediately after the first failure | Save compute during CI |
| `--indirect-selection` | Control attached test selection (`eager`, `cautious`, `buildable`, `empty`) | Fine-tune test scope |
| `--vars` | Pass runtime YAML/JSON variables into Jinja `var()` | `'{"run_date": "2026-12-23"}'` |

### Slim CI Pattern on Databricks

Instead of rebuilding your entire production DAG on every pull request, compare the PR branch against production's saved `manifest.json` and defer unchanged upstream models to `prod`:

```bash
dbt build \
  --select state:modified+ \
  --defer \
  --state ./prod_artifacts \
  --target ci \
  --fail-fast
```

## Essential Companion Commands

- **`dbt ls` (`dbt list`)**: Print every resource matched by a selector without compiling or running warehouse queries.
- **`dbt show --select model --limit 10`**: Execute and print sample output rows directly in your terminal.
- **`dbt retry`**: Re-run only the failed and skipped nodes from the immediately preceding invocation.
- **`dbt seed`**: Load CSV files from `seeds/` into Databricks tables.
- **`dbt snapshot`**: Execute SCD Type 2 change-capture history tables.
- **`dbt clone`**: Shallow-clone Delta tables from a `--state` environment into dev/CI without copying data.
- **`dbt source freshness`**: Check SLA timestamps on raw source tables (`dbt freshness` in v2 checks both sources and models and writes `target/freshness.json`).
- **`dbt lint` (v2 only)**: Run the built-in SQL linter (reads existing `.sqlfluff` rules; supports `--fix`).

## CLI Changes to Watch Between dbt v1 and dbt v2

| Command or Flag | dbt v1.12 (Python) | dbt v2 (Rust) |
| :--- | :--- | :--- |
| `--models`, `--model`, `-m` | Deprecated warning | **Raises an error** (must use `--select` / `-s`) |
| `--partial-parse` / `--no-partial-parse` | Supported | Unsupported in job runs (logs warning `dbt1700`) |
| `--batch-tests` | Not available | Supported on `test` and `build` |
| `--static-analysis` | Not available | `off`, `baseline`, or `strict` |
| `dbt lint` / `dbt freshness` | Not available | Built-in v2 commands |
| `dbt build --full-refresh` on snapshots | Respects flag/config depending on version | Snapshots ignore `--full-refresh` to preserve history |

## Practical Daily Workflows

### Local Feature Iteration

```bash
# 1. Confirm connection once per session
dbt debug

# 2. Preview what your selector matches
dbt ls --select +fct_orders

# 3. Validate SQL locally (v2) or render Jinja (v1)
dbt compile --select fct_orders --static-analysis strict

# 4. Build modified models while reusing prod upstream tables
dbt build --select state:modified+ --defer --state ./prod_artifacts

# 5. Inspect a few output rows
dbt show --select fct_orders --limit 10
```

### Recovering From a Failed Production Run

```bash
# Fix the SQL/data issue, then pick up exactly where the last run failed
dbt retry

# Or select failed nodes + downstream explicitly using previous target artifacts
dbt build --select result:error+ --state ./target --target prod
```

## Key Takeaways

- **Five commands cover the entire lifecycle**: `debug` verifies connectivity, `compile` renders SQL without writing tables, `run` builds models, `test` queries for failing rows, and `build` orchestrates seeds, models, snapshots, and tests together in DAG order.
- **Always prefer `dbt build` for real pipelines**: Interleaving tests directly after each model stops bad data before it overwrites downstream Gold tables.
- **Control blast radius with selectors**: Master `+model`, `model+`, `path:`, `tag:`, commas (AND), spaces (OR), and `--exclude`, and verify selections first with `dbt ls`.
- **Combine `--state`, `--defer`, and `--empty` to cut Databricks spend**: Slim CI builds only `state:modified+` against production's manifest while `--empty` validates DDL cheaply.
- **Switch all scripts off `--models`**: dbt v2 rejects `--models` / `-m` with an error; standardize on `--select` / `-s` everywhere.

> [!Tip]
> **Make `dbt ls` your safety habit**: Before running `--full-refresh` or large selector expressions against a shared Databricks catalog, run the exact same `--select` and `--exclude` flags with `dbt ls` first to confirm the precise list of affected nodes.
