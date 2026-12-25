# Artifacts, manifest.json, run_results.json, Logs, and Debugging

Every time dbt runs, it leaves behind a rich trail of **JSON metadata artifacts**, **rendered SQL files**, and **execution logs** inside `target/` and `logs/`. Learning to read these outputs turns debugging from guesswork into fast root-cause analysis and unlocks automated CI/CD, alerting, SLA tracking, and Databricks cost observability.

## Complete Map of dbt Artifacts (`target/`)

```text
target/
  manifest.json           # Entire project DAG, code, configs, tests, metadata
  run_results.json        # Per-node status, timing, row counts, and error messages
  catalog.json            # Live Unity Catalog column names, types, and stats
  freshness.json          # Sources + models freshness results (dbt v2)
  sources.json            # Source freshness results (legacy + v2 compat)
  graph_summary.json      # Lightweight node dependency summary
  semantic_manifest.json  # MetricFlow / Semantic Layer metadata (when defined)
  compiled/<project>/     # Pure rendered SELECT SQL (no DDL/DML wrappers)
  run/<project>/          # Full executable Databricks DDL/DML scripts
logs/
  dbt.log                 # Complete timestamped debug trace (SQL + adapter logs)
```

| Artifact | Produced By | What It Answers |
| :--- | :--- | :--- |
| **`manifest.json`** | `parse`, `compile`, `run`, `test`, `build`, `docs generate` | What resources exist? What depends on what? What changed (`--state`)? |
| **`run_results.json`** | `run`, `test`, `build`, `seed`, `snapshot`, `compile`, `docs generate` | Which nodes passed, failed, warned, or were skipped? How long did each take? |
| **`catalog.json`** | `dbt docs generate` | What physical columns and Databricks SQL types exist in Unity Catalog? |
| **`freshness.json`** | `dbt freshness` *(dbt v2.0+)* | Are both raw sources and Gold models within freshness SLAs? |
| **`sources.json`** | `dbt source freshness` *(and `dbt freshness` compat)* | Are raw Bronze sources fresh? |
| **`compiled/` & `run/`** | `compile`, `run`, `test`, `build` | What **exact** SQL did Jinja render vs what DDL/DML did Databricks run? |

> [!Important]
> **Artifacts overwrite on every command**: Running `dbt compile` or `dbt ls` can overwrite `target/manifest.json` or `target/run_results.json` from your previous `dbt build`. Archive artifacts per run to a Unity Catalog Volume, S3/ADLS/GCS bucket, or separate folder (`--target-path`) whenever you need history or `--state` comparisons.

## Inside `manifest.json` (The Project Brain)

`manifest.json` is the single richest JSON file dbt produces. It powers Slim CI (`--state`), `--defer`, `dbt docs`, Airflow/Dagster integrations, and governance audits.

Top-level keys you will query most often:

- **`metadata`**: dbt version, project name, invocation ID, generation timestamp.
- **`nodes`**: Every model, seed, snapshot, test, analysis, hook, and operation (`model.<pkg>.<name>`, `test.<pkg>.<name>`), including raw SQL, `compiled_code`, resolved `config`, `relation_name` (`prod.gold.fct_orders`), `columns`, `description`, and `tags`.
- **`sources`**: Every source table declared in `_sources.yml` and its freshness rules.
- **`macros`**: All project and package Jinja macros.
- **`exposures`** / **`unit_tests`** / **`metrics`** / **`functions`**: Registered downstream assets, unit tests, metrics, and UDFs.
- **`parent_map`** & **`child_map`**: Instant lookup dictionaries mapping every node ID to its upstream parents and downstream children.

## Inside `run_results.json` (Execution Telemetry)

`run_results.json` records what actually happened during an execution. Each entry inside `results[]` contains:

```json
{
  "status": "success",
  "timing": [
    { "name": "compile", "started_at": "...", "completed_at": "..." },
    { "name": "execute", "started_at": "...", "completed_at": "..." }
  ],
  "thread_id": "Thread-2",
  "execution_time": 14.82,
  "adapter_response": {
    "_message": "OK",
    "query_id": "01ef9876-5432-1abc-def0-1234567890ab"
  },
  "message": "OK",
  "failures": null,
  "unique_id": "model.my_databricks_project.fct_orders"
}
```

Key fields for observability and alerting:
- **`status`**: `success`/`pass`, `error`/`fail`, `warn`, or `skipped` (downstream of a failed model in `dbt build`).
- **`execution_time`** and **`timing[]`**: Breaks down *compile* time (Jinja/local CPU) vs *execute* time (Databricks SQL Warehouse duration).
- **`failures`**: Exact violating row count on data tests.
- **`adapter_response`**: Contains adapter details such as Databricks query status and **query ID**, letting you jump straight into **Databricks Query History** or `system.query.history`!

## Ready-to-Use Artifact Audit One-Liners

### Find the 10 Slowest Models From the Last Run

```bash
python -c "
import json
r = json.load(open('target/run_results.json'))
slow = sorted(r['results'], key=lambda x: x.get('execution_time', 0), reverse=True)[:10]
for x in slow:
    print(f\"{x['execution_time']:6.1f}s  [{x['status']}]  {x['unique_id']}\")
"
```

### List All Failed or Skipped Nodes

```bash
jq -r '.results[] | select(.status == "error" or .status == "fail" or .status == "skipped") | "\(.status)\t\(.unique_id)\t\(.message)"' target/run_results.json
```

### Find Gold Marts Missing Primary-Key `unique` Tests

```bash
python -c "
import json
m = json.load(open('target/manifest.json'))
tested = {
    t['attached_node']
    for t in m['nodes'].values()
    if t['resource_type'] == 'test' and t.get('test_metadata', {}).get('name') == 'unique'
}
for uid, node in m['nodes'].items():
    if node['resource_type'] == 'model' and '/marts/' in node['original_file_path'] and uid not in tested:
        print('MISSING UNIQUE TEST:', node['name'])
"
```

## Reading Logs and Controlling Verbosity

Even when terminal output looks brief, **`logs/dbt.log`** records detailed timestamps, rendered SQL queries, Databricks driver messages, and full Python/Rust stack traces.

| Flag | Purpose | Example |
| :--- | :--- | :--- |
| **`--debug`** (`-d`) | Verbose debug logging to console & `dbt.log` *(global flag, NOT `dbt debug`!)* | `dbt -d build --select fct_orders` |
| **`--quiet`** (`-q`) | Suppress non-error noise in clean CI outputs | `dbt -q ls --select tag:daily` |
| **`--log-format json`** | Emit structured JSON logs for Datadog, Splunk, CloudWatch | `dbt --log-format json build` |
| **`--warn-error`** | Promote warnings to hard errors (great for strict CI checks) | `dbt --warn-error parse` |
| **`--log-level-file debug`** | Keep console clean while saving full debug details to `logs/dbt.log` | `dbt build --log-level-file debug` |
| **`--target-path`** | Write outputs to a custom folder to avoid clobbering `./target` | `dbt compile --target-path ./tmp_target` |

## Connecting dbt Logs to Databricks System Tables

Combining `run_results.json` (or `dbt-databricks` automatic **`query_tags`**) with Databricks **`system.query.history`** and **`system.billing.usage`** exposes exact DBU cost and I/O bottlenecks per model:

```sql
-- Inspect slow or high-scan dbt queries inside Databricks Unity Catalog system tables
SELECT
    statement_id,
    compute.warehouse_id,
    execution_status,
    total_duration_ms / 1000.0 AS duration_s,
    read_bytes / 1e9 AS read_gb,
    read_files,
    pruned_files,
    statement_text
FROM system.query.history
WHERE statement_text LIKE '%fct_orders%'
  AND start_time >= CURRENT_TIMESTAMP() - INTERVAL 7 DAYS
ORDER BY total_duration_ms DESC
LIMIT 20;
```

Check `read_files` vs `pruned_files`: if `pruned_files` is near zero on a massive incremental `MERGE`, check your `liquid_clustered_by` and `incremental_predicates` configs.

## Systematic 5-Step Debugging Playbook

When a dbt build fails in development or production, work through the exact same sequence every time:

1. **Read the bottom error summary carefully**: Distinguish between *parse/compilation* errors (bad YAML, Jinja syntax, missing `ref()`) and *database/runtime* errors (Databricks SQL syntax, duplicate `MERGE` key, `PERMISSION_DENIED`, warehouse timeout).
2. **Inspect the exact generated SQL**: Open **`target/compiled/.../<model>.sql`** (for pure logic) and **`target/run/.../<model>.sql`** (for `CREATE OR REPLACE` / `MERGE INTO` wrapper DDL). Most Jinja bugs jump out instantly.
3. **Reproduce inside Databricks SQL Editor or `dbt show`**: Paste the compiled SQL directly (or run `dbt show --select <model> --limit 10` / `--store-failures` on tests) to see real failing rows and Photon query plans.
4. **Check `logs/dbt.log` (or rerun with `dbt -d`)**: Look right above the failure for the exact statement ID, Unity Catalog object name, and driver traceback.
5. **Fix cleanly and recover fast**: After fixing the root cause, run **`dbt retry`** (or `dbt build --select result:error+ --state ./target`) instead of rebuilding every already-succeeded model from scratch.

> [!Tip]
> **Keep `target/` artifacts archived after every prod run**: Uploading `manifest.json`, `run_results.json`, and `freshness.json` into a date-partitioned Unity Catalog Volume (or monitoring table via `on-run-end` / packages like Elementary) lets you chart model duration creep over months before a 2-minute job silently becomes a 45-minute bill.

## Common Debugging Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Running `dbt debug` expecting verbose logs | Only runs connectivity test | Use global `-d` / `--debug` **before** subcommand (`dbt -d run`) |
| Debugging Jinja inside source `.sql` without opening `target/compiled/` | Missing commas, bad quotes, or stale `ref()` stay hidden | Always inspect rendered SQL in `target/compiled/` and `target/run/` |
| Re-running entire prod job after fixing 1 failed mart | Wastes DBUs rebuilding 200 healthy upstream tables | Use **`dbt retry`** |
| Looking at console output only when CI crashes | Truncated stack trace hides root cause | Check `logs/dbt.log` (upload as CI failure artifact!) |
| Committing `target/` or `logs/` to Git | Bloated repo and constant merge conflicts | Keep both inside `.gitignore` |

## Key Takeaways

- **Three artifacts drive most automation**: **`manifest.json`** describes the entire project graph and configs, **`run_results.json`** tracks per-node status, timing, failures, and query IDs, and **`catalog.json`** captures live Unity Catalog column schemas.
- **Inspect both SQL folders**: `target/compiled/` holds pure rendered `SELECT` logic; `target/run/` holds the full Databricks DDL/DML wrapper actually executed.
- **Use structured logs and `--debug` (`-d`)**: Remember `target/` overwrites on every command, persist production artifacts externally, emit `--log-format json` for observability stacks, and upload `logs/dbt.log` when CI fails.
- **Bridge dbt to Databricks system tables**: Pair `query_tags` / `query_id` with `system.query.history` to audit `read_files`, `pruned_files`, duration, and DBU spend per model.
- **Follow the 5-step playbook**: Classify parse vs runtime error, inspect `target/compiled/` + `target/run/`, reproduce rows (`--store-failures` / `dbt show`), inspect `logs/dbt.log`, and recover efficiently with **`dbt retry`**.

> [!Tip]
> **Upload `logs/dbt.log` and `target/run_results.json` on CI failures**: Adding an `if: always()` artifact upload step in GitHub Actions gives reviewers instant access to exact failing SQL and full debug logs without having to re-run the PR pipeline.
