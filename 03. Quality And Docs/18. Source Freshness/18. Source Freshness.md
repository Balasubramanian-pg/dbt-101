# Source Freshness

**Freshness checks** monitor whether upstream raw tables (and, starting in **dbt v2**, models as well) received new data within your expected SLA. Data tests catch *bad* rows inside a table; freshness checks catch the silent failure where ingestion stops completely and dashboards serve yesterday's (or last week's) accurate-looking numbers.

## Why Freshness Checks Matter

A pipeline that fails loudly triggers alerts immediately. A silent ingestion stall (a broken Fivetran sync, paused Auto Loader stream, or expired API token) lets `dbt build` succeed with zero errors while executives read stale data.

> [!Important]
> **`dbt build` does NOT run freshness checks**: Freshness runs separately via **`dbt freshness`** (v2 recommended) or **`dbt source freshness`** (legacy, sources only). Schedule it explicitly ahead of or alongside `dbt build` in your orchestrator.

## The Three Ways dbt Measures Freshness

For any source or model declaring `warn_after` or `error_after`, dbt determines the most recent timestamp using one of three methods:

| Method | When Used | How dbt Checks It | Databricks Notes |
| :--- | :--- | :--- | :--- |
| **`loaded_at_query`** (v1.10+) | Explicitly configured | Executes your custom SQL query returning a single timestamp | Ignores `filter:`; cannot be combined with `loaded_at_field` |
| **`loaded_at_field`** | Explicitly configured | Runs `MAX(<loaded_at_field>)` against the table | Supports `filter:` to prune Delta partitions |
| **Adapter metadata** | Neither field nor query set | Reads last-modified metadata (e.g., `system.information_schema.tables`) | Cheap and fast; works for sources and materialized models (`table`, `incremental`, `materialized_view`), **not** `view` |

Setting **both** `loaded_at_field` and `loaded_at_query` on the same resource raises a parse error.

## Configuring Freshness in Modern YAML (v1.10+ and v2)

Freshness settings live inside a `config:` block on the source (applies to all its tables), overridden per table, or applied in `dbt_project.yml` under `sources:` (`+freshness:`). Both `warn_after` and `error_after` require **`count`** (positive integer) and **`period`** (`minute`, `hour`, or `day`).

```yaml
# models/staging/stripe/_sources.yml
version: 2

sources:
  - name: raw_stripe
    database: "{{ 'prod_bronze' if target.name == 'prod' else 'dev_bronze' }}"
    schema: stripe_raw

    # Default SLA inherited by every table under raw_stripe
    config:
      loaded_at_field: _fivetran_synced
      freshness:
        warn_after: { count: 2, period: hour }
        error_after: { count: 6, period: hour }
        filter: "_fivetran_synced >= CURRENT_TIMESTAMP() - INTERVAL 3 DAYS"

    tables:
      - name: charges
        description: "Hourly synced payment attempts."

      - name: webhook_events
        description: "Tighter SLA for near-real-time event feed."
        config:
          freshness:
            warn_after: { count: 15, period: minute }
            error_after: { count: 1, period: hour }
            filter: "_fivetran_synced >= CURRENT_TIMESTAMP() - INTERVAL 1 DAY"

      - name: static_country_codes
        description: "Reference lookup updated annually."
        config:
          freshness: null   # Disables freshness checking on this table
```

### Model Freshness in dbt v2

Starting in **dbt v2.0**, you can also attach `freshness:` under a model's `config:` block to monitor SLA timeliness on Gold marts directly:

```yaml
# models/marts/finance/_finance__models.yml
version: 2

models:
  - name: fct_orders
    config:
      freshness:
        warn_after: { count: 4, period: hour }
        error_after: { count: 12, period: hour }
```

Because `fct_orders` is materialized as a Delta `table` or `incremental` model, omitting `loaded_at_field` lets dbt v2 inspect Databricks table metadata automatically without scanning rows.

## Commands and JSON Artifacts (`freshness.json` vs `sources.json`)

| Command | Scope | Artifact Written | Status |
| :--- | :--- | :--- | :--- |
| **`dbt freshness`** | Both **sources and models** with freshness configured | `target/freshness.json` (+ `target/sources.json` when sources are checked) | **Recommended (v2.0+)** |
| **`dbt source freshness`** | **Sources only** | `target/sources.json` | Legacy (retained for backward compatibility) |

```bash
# Check every source and model with freshness configured (dbt v2)
dbt freshness

# Check one source schema or one specific table
dbt freshness --select source:raw_stripe
dbt freshness --select source:raw_stripe.charges

# Legacy command (dbt v1 or backward-compatible CI scripts)
dbt source freshness --select source:raw_stripe

# Save output to a custom location for state comparison
dbt source freshness -o ./current_state/sources.json
```

Each entry in `target/freshness.json` records `unique_id`, `resource_type` (`source` or `model`), `max_loaded_at`, `snapshotted_at`, `max_loaded_at_time_ago_in_s`, `status` (`Pass`, `Warn`, or `Error`), and the configured `criteria`.

> [!Tip]
> **Prefer `dbt freshness` in dbt v2**: It covers both raw sources and published Gold models in a single command while still writing legacy `target/sources.json` whenever sources are included, keeping existing dashboards and alerts working.

## Turning Freshness Into Cost Savings (State-Aware Runs)

Freshness checks do more than send Slack alerts; they can skip unnecessary Databricks builds when raw data has not changed:

- **Classic CLI pattern (`source_status:fresher+`)**: Compare today's `sources.json` against the previous run's saved `sources.json` and rebuild only downstream branches whose sources actually received new rows:

```bash
# Run after saving the previous run's sources.json inside ./prev_state/
dbt build --select source_status:fresher+ --state ./prev_state
```

- **dbt v2 + dbt State**: Tracks warehouse metadata automatically to detect upstream data changes without needing manual `warn_after` / `error_after` rules for change detection. Use **`lag_tolerance`** (for example, `+state: { lag_tolerance: "15m" }`) to control how aggressively downstream models rebuild.

## Databricks Cost and Accuracy Best Practices

- **Pick ingestion timestamps, not business timestamps**: Checking `MAX(order_date)` fires false alarms during quiet weekends or holidays when no orders occur even though Fivetran/Auto Loader synced normally. Prefer `_fivetran_synced`, `_ingested_at`, or metadata last-modified time.
- **Add `filter:` on large Delta tables**: When using `loaded_at_field` on multi-terabyte tables, add a date or timestamp `filter:` so Databricks prunes old Parquet files instead of running full-table `MAX()` scans.
- **Use metadata freshness when valid**: Omitting `loaded_at_field` avoids table scans entirely on Delta tables (note: if an ingestion job runs every hour with *zero* new rows and updates table metadata via a no-op write, metadata timestamps can look fresh even when no real business rows arrived).
- **Watch timezones and string timestamps**: `loaded_at_field` expects a timestamp/date column in UTC-consistent units; cast string timestamps carefully or test `loaded_at_query` behavior on your exact `dbt-databricks` version.
- **Know how exit codes behave in jobs**: Running `dbt freshness` as a sequential step stops subsequent job steps when a source reports `Error`. In **the dbt platform**, toggling the *Run source freshness* checkbox runs it non-blocking so downstream healthy sources still build.

## Common Freshness Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Setting both `loaded_at_field` and `loaded_at_query` | Parse error | Pick exactly one |
| Putting `freshness:` outside `config:` in YAML | Parse error or warning in v1.10+ / v2 | Nest under `config:` |
| Providing only `count` or only `period` | Parse warning followed by runtime failure | Always supply both `count` and `period` |
| Measuring a static lookup table | Constant stale `ERROR` alerts | Set `config: { freshness: null }` on that table |
| Expecting `dbt build` to run freshness checks | Broken ingestion goes undetected | Run `dbt freshness` / `dbt source freshness` explicitly |
| Checking `view` models with metadata freshness | Error (views lack storage modified time) | Supply `loaded_at_field` or `loaded_at_query` |

## Key Takeaways

- **Freshness catches silent pipeline stalls**: Tests catch bad rows; freshness catches stopped ingestion and stale tables before stakeholders notice.
- **Use `dbt freshness` in dbt v2**: It checks both sources and models in one run, writing `target/freshness.json` (plus `sources.json` for backward compatibility). `dbt source freshness` remains supported for sources-only legacy scripts.
- **Understand the three timestamp sources**: `loaded_at_query` (custom SQL), `loaded_at_field` (`MAX(col)` with optional `filter:` pruning), and zero-scan adapter metadata (supported on Delta tables and materialized models, not views).
- **Measure ingestion time, prune Delta scans**: Track sync/ingestion timestamps rather than business event dates, disable checks on static tables (`freshness: null`), and bound large scans with `filter:`.
- **Gate compute on freshness**: Pair `source_status:fresher+` (classic CLI) or **dbt State** + `lag_tolerance` (v2) to avoid rebuilding downstream Databricks marts when nothing changed.

> [!Tip]
> **Remember `dbt build` skips freshness**: Always schedule `dbt freshness` (or `dbt source freshness`) as an explicit step ahead of `dbt build` (or non-blocking alongside it) and persist `target/freshness.json` across runs to track SLA trends over time.
