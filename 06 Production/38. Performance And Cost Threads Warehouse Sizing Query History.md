# Performance and Cost: Threads, Warehouse Sizing, and Query History

Fast, affordable dbt pipelines on Databricks rarely come from randomly bumping a SQL Warehouse from `Small` to `2X-Large`. Follow a strict optimization order instead: **skip unnecessary work first**, **prune scanned bytes second**, **right-size your SQL Warehouse third**, and **tune `threads` fourth**. Combining dbt metadata (`run_results.json`, `query_tags`) with Databricks **`system.query.history`** turns every tuning decision into measurable engineering instead of guesswork.

## The Cost Optimization Hierarchy

| Priority | Lever | Examples on dbt + Databricks | Typical Impact |
| :--- | :--- | :--- | :--- |
| **1. Skip work** | Run fewer models and tests | Slim CI (`state:modified+`), **dbt State** (`lag_tolerance`), v2 `--batch-tests`, `skip_optimize: true` | **Highest** (eliminates entire queries) |
| **2. Shrink work** | Scan and rewrite fewer bytes | `incremental`, `replace_where` / `microbatch`, `liquid_clustered_by`, `incremental_predicates`, `where:` on tests, `dev` date sampling | **Very high** (turns TB scans into GB/MB) |
| **3. Right-size compute** | Match warehouse to workload | **Serverless SQL Warehouse**, aggressive auto-stop, separate BI vs dbt warehouses, fix disk spills | **High** (cuts idle & spin-up waste) |
| **4. Tune `threads`** | Match DAG width to concurrency | Set `threads` in `profiles.yml` or `--threads` CLI flag | **Moderate** (shortens wall-clock run time) |

## 1. Tuning `threads` in `profiles.yml`

**`threads`** sets the maximum number of independent DAG branches dbt submits to Databricks *simultaneously*.

- **What `threads` speeds up**: Wide DAG waves (for example, building 12 independent staging models or running 20 independent data tests in parallel).
- **What `threads` does NOT speed up**: A single slow 15-minute `MERGE INTO` query still runs on **one** thread regardless of whether `threads` is `4` or `32`.

### Matching `threads` to SQL Warehouse Concurrency

By default, Databricks SQL Warehouses auto-scale clusters based on query queueing and execution load (with **Intelligent Workload Management (IWM)** on Serverless dynamically routing queries across clusters) [1.1.1, 1.1.2]. Sending far more concurrent dbt queries than one cluster can absorb triggers queueing or spins up extra billing clusters prematurely.

| Scenario | Recommended `threads` | Warehouse Setup | Watch For |
| :--- | :--- | :--- | :--- |
| **Local `dev` / small CI** | `4` | Serverless `2X-Small` or `X-Small` (max 1 cluster) | Fast iteration without scaling surprise clusters |
| **Standard `prod` (SQL)** | `8` | Serverless `X-Small` to `Medium` (auto-scale 1 to 2 clusters) | Solid balance of parallelism and low idle tail |
| **Wide DAG (hundreds of light views/tests)** | `12` to `16` | Serverless `Small` or `Medium` (auto-scale 1 to 3 clusters) | Check `waiting_at_capacity_duration_ms` in Query History |
| **Single giant `MERGE` bottleneck** | Keep `4` to `8` | Tune clustering/size of that single model instead | Extra `threads` cannot parallelize one model |

Override `threads` temporarily to benchmark wall-clock time without editing `profiles.yml`:

```bash
dbt build --select +tag:daily --threads 8 --target prod
dbt build --select +tag:daily --threads 16 --target prod
```

> [!Tip]
> **Watch `threads` during `--batch-tests` or `microbatch` runs**: With `concurrent_batches: true`, a single `microbatch` model can fan out across all available `threads` at once. Check queueing metrics before raising `threads` above `16`.

## 2. Sizing and Configuring SQL Warehouses for dbt

Databricks SQL Warehouse capacity doubles at every T-shirt step (`2X-Small` -> `X-Small` -> `Small` -> `Medium` -> `Large`, doubling DBU/hour rate at each step). That means **a `Medium` warehouse that finishes in 5 minutes costs the same DBUs as a `Small` warehouse taking 10 minutes**—and costs *less* if `Small` was spilling intermediate joins to disk!

### Five High-Leverage Warehouse Rules

1. **Default to Serverless SQL Warehouses**: Serverless starts in seconds (eliminating long idle windows waiting for VMs), enables **Photon** automatically, and uses tight auto-stop (as low as **1 to 5 minutes** for dev/CI) without paying for idle cluster warm-up [1.1.2].
2. **Isolate workloads onto separate warehouses**: Put **interactive BI dashboards**, **production dbt batch jobs**, and **dev/CI** on distinct SQL Warehouses. Separation prevents heavy nightly `MERGE INTO` builds from slowing executive dashboards, lets each warehouse use its own auto-stop policy, and makes DBU chargeback clean inside `system.billing.usage` [1.2.3].
3. **Avoid turning off auto-stop in dev**: Keep dev/CI auto-stop at **5 minutes** so a forgotten afternoon session stops billing immediately.
4. **Right-size by disk spills, not guesswork**: Upsize one T-shirt step *only* when heavy dbt models show sustained `spilled_local_bytes > 0` [1.2.1]; downsize when CPU/memory sit lightly loaded and runtimes barely change.
5. **Control `OPTIMIZE` inside high-frequency runs**: When Unity Catalog **Predictive Optimization** handles managed Delta tables, pass `skip_optimize: true` (or `DATABRICKS_SKIP_OPTIMIZE=true`) so dbt does not burn synchronous warehouse time re-running `OPTIMIZE` on every incremental update.

> [!Important]
> **Never size a warehouse solely for your single slowest bad SQL query**: One missing `is_incremental()` filter or unclustered `JOIN` can make a `Large` warehouse look "necessary." Fix the model SQL and liquid clustering first before permanently upsizing compute.

## 3. Finding Bottlenecks With `query_tags` and `system.query.history`

`dbt-databricks` attaches metadata **query tags** automatically, and you can enrich them in `profiles.yml`, `dbt_project.yml`, or model `config()` (model tags override profile tags, which override dbt defaults).

```yaml
# profiles.yml excerpt
query_tags:
  env: prod
  team: analytics_engineering
  workload: dbt_nightly
```

### The Five Query History Metrics That Tell You What to Fix

Query Databricks **`system.query.history`** to diagnose performance scientifically [1.2.1]:

| Column in `system.query.history` | What High Values Mean | Exact Fix |
| :--- | :--- | :--- |
| **`total_duration_ms`** | Slowest models overall | Start optimization here (Pareto: top 5 models often drive 70%+ of runtime) |
| **`waiting_at_capacity_duration_ms`** | Queries queued waiting for warehouse capacity [1.2.1] | Lower `threads`, stagger overlapping jobs, or raise `max_num_clusters` [1.1.2] |
| **`spilled_local_bytes`** | Joins/aggregations ran out of RAM and spilled to disk [1.2.1] | Aggregate earlier, filter rows, or **upsize warehouse one step** |
| **`read_files` vs `pruned_files`** | Low pruning ratio (scanning old Delta files needlessly) [1.2.1] | Add **`liquid_clustered_by`** + **`incremental_predicates`** |
| **`read_bytes` vs `produced_rows`** | Scanning GB/TB to output tiny row counts [1.2.1] | Add missing `is_incremental()`, `where:` on tests, or upstream filter |

### Diagnostic SQL Query for dbt Performance Reviews

```sql
-- Top 20 heaviest dbt queries over the last 7 days
SELECT
    statement_id,
    compute.warehouse_id,
    execution_status,
    ROUND(total_duration_ms / 1000.0, 1) AS duration_s,
    ROUND(waiting_at_capacity_duration_ms / 1000.0, 1) AS queue_s,
    ROUND(spilled_local_bytes / 1e9, 2) AS spilled_gb,
    ROUND(read_bytes / 1e9, 2) AS read_gb,
    read_files,
    pruned_files,
    produced_rows,
    LEFT(statement_text, 160) AS sql_preview
FROM system.query.history
WHERE start_time >= CURRENT_TIMESTAMP() - INTERVAL 7 DAYS
  AND compute.warehouse_id = '<prod_dbt_warehouse_id>'
  AND execution_status = 'FINISHED'
ORDER BY total_duration_ms DESC
LIMIT 20;
```

Pair `compute.warehouse_id` with **`system.billing.usage`** to track monthly DBU spend trends per warehouse alongside model runtime trends from archived `target/run_results.json` [1.2.3].

## Identifying Compile Bottlenecks vs Warehouse Bottlenecks

When a dbt job feels slow, check **`timing[]`** inside `target/run_results.json` before touching Databricks:

- **Long `compile` time**: Heavy Python parsing (dbt v1 on large DAGs), unguarded `run_query()` macros running during compilation, or massive Jinja loops. Fix by trimming dynamic introspective macros, moving to **dbt v2 (Rust)**, or cutting unused packages.
- **Long `execute` time**: Warehouse work (scans, shuffles, spills, queueing, or cold starts). Diagnose directly inside **`system.query.history`** using the SQL query above.
- **Long gaps *between* models**: Check `thread_id` timeline—usually a narrow critical-path bottleneck (one model blocking 40 downstream models), solvable by splitting heavy logic or moving downstream branches earlier in the DAG.

## Practical Monthly FinOps Review Loop

1. **Rank the top 10 slowest models** from archived `run_results.json` (`execution_time`).
2. **Pull `system.query.history`** for those statements and check `queue_s`, `spilled_gb`, `read_gb`, and `read_files` vs `pruned_files` [1.2.1].
3. **Fix the biggest waste first**: convert full refreshes to `incremental` / `replace_where` / `microbatch`, prune tests with `where:` (or v2 `--batch-tests`), add `liquid_clustered_by` + `incremental_predicates`, and enable `skip_optimize: true` if Predictive Optimization is active.
4. **Re-benchmark `threads` and warehouse size** once SQL is lean, then verify total monthly DBUs dropped inside **`system.billing.usage`** [1.2.3].

## Key Takeaways

- **Optimize in strict order**: Skip unnecessary queries (`dbt State`, Slim CI, `--batch-tests`), shrink bytes scanned (`incremental`, liquid clustering, `incremental_predicates`, `where:` test filters), right-size warehouses, then tune `threads`.
- **Use separate Serverless SQL Warehouses**: Split interactive BI, production dbt batch, and dev/CI onto distinct Serverless warehouses with tight auto-stop (5 min in dev) for fast starts, zero contention, and accurate chargeback.
- **`threads` only speeds up parallel branches**: Raising `threads` helps wide DAG waves, never a single slow `MERGE INTO`—and excessive threads trigger warehouse queueing (`waiting_at_capacity_duration_ms`).
- **Diagnose scientifically with `system.query.history`**: Monitor `spilled_local_bytes` (undersized RAM), `read_files` vs `pruned_files` (missing clustering/predicates), and `read_bytes` vs `produced_rows` (missing incremental filters) [1.2.1].
- **Separate compile slowness from warehouse slowness**: Inspect `compile` vs `execute` in `run_results.json` so you fix slow Jinja/parsing separately from slow Photon queries.

> [!Tip]
> **Remember the doubling rule on Databricks SQL Warehouses**: If a `Medium` warehouse finishes a clean, zero-spill dbt build in half the time of a `Small` warehouse, total DBU spend is essentially identical—meaning you can buy faster SLA completion for free whenever auto-stop is tight.
