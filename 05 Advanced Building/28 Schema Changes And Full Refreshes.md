# Schema Changes and Full Refreshes

Incremental models stay fast precisely because they skip rebuilding the whole table on every run. The tradeoff appears whenever a model's SQL gains, removes, renames, or changes the type of a column. dbt controls how incremental tables evolve through **`on_schema_change`**, and handles full rebuilds through **`--full-refresh`** and the **`full_refresh`** config.

## The Four `on_schema_change` Modes

Set `on_schema_change` in `dbt_project.yml`, YAML, or inside a model's `{{ config(...) }}` block:

```sql
{{ config(
    materialized='incremental',
    incremental_strategy='merge',
    unique_key='order_id',
    on_schema_change='append_new_columns'
) }}
```

| Mode | New Column Added in SQL | Column Removed from SQL | Historical Rows Backfilled? | Best Fit |
| :--- | :--- | :--- | :--- | :--- |
| **`ignore`** *(default)* | Ignored (not added to table) | Usually causes write error | No | Legacy default; avoid on active models |
| **`fail`** | Stops run with explicit error | Stops run with explicit error | No | Strict schemas where changes must be reviewed |
| **`append_new_columns`** | Added to target Delta table | Left untouched in table | **No** (old rows get `NULL`) | **Best default** for additive, backward-compatible evolution |
| **`sync_all_columns`** | Added to target Delta table | Dropped from target table | **No** (old rows get `NULL`) | Intentional schema mirroring (use carefully) |

> [!Important]
> **None of the `on_schema_change` modes backfill history**: Adding a `discount_usd` column under `append_new_columns` populates incoming rows only. Older rows hold `NULL` until you run a targeted backfill (`UPDATE`, `microbatch` window, or `--full-refresh`).

## Databricks-Specific Schema Evolution Rules

### 1. Name-Based Matching (`INSERT BY NAME`)

Earlier `dbt-databricks` releases matched columns by **position** when syncing schemas, risking silent data corruption if a new column was inserted in the *middle* of a `SELECT` statement. Modern `dbt-databricks` emits Databricks **`INSERT BY NAME`** across `append`, `insert_overwrite`, `replace_where`, `delete+insert`, and `merge` (requires a SQL Warehouse or **DBR 12.2 LTS+**; teams on older runtimes must stay on `dbt-databricks` 1.10.x).

### 2. Dropping Columns Requires Delta Column Mapping

Delta Lake tables created without column mapping reject `ALTER TABLE ... DROP COLUMN`. If you use `on_schema_change: 'sync_all_columns'` and remove columns, enable Delta column mapping in `tblproperties` (note: once enabled, it cannot be trivially reversed on existing readers):

```sql
{{ config(
    materialized='incremental',
    on_schema_change='sync_all_columns',
    tblproperties={
        'delta.columnMapping.mode': 'name',
        'delta.minReaderVersion': '2',
        'delta.minWriterVersion': '5'
    }
) }}
```

### 3. Two Blind Spots `on_schema_change` Does NOT Catch

- **Data type changes**: `on_schema_change` compares **top-level column names**, not types. Changing `amount` from `DECIMAL(10, 2)` to `DECIMAL(18, 2)` or `INT` to `STRING` is not automatically migrated by `append_new_columns`.
- **Nested `STRUCT` fields**: Adding or removing a field *inside* a nested `STRUCT` / `RECORD` column does not trigger `on_schema_change`, even under `sync_all_columns`.

### 4. Interaction With Model Contracts

Enforced model contracts (`contract: { enforced: true }`) restrict which `on_schema_change` values you may combine with `incremental`:

- **Allowed**: `append_new_columns` or `fail`
- **Forbidden**: `sync_all_columns` (cannot drop contracted columns silently)
- **Unsafe / invalid**: `ignore` (creates drift between the YAML contract and actual Delta DDL)

## Handling Renames Safely Without Breaking BI

dbt sees a column rename (`amount` -> `gross_amount`) as **one drop plus one add**, which risks wiping historical values in `gross_amount` if you only run incrementally. Follow a zero-downtime sequence for important Gold marts:

1. Add the new column (`gross_amount`) alongside the old column (`amount`) using `append_new_columns`.
2. Backfill `gross_amount` for historical rows (targeted `UPDATE`, `microbatch`, or scheduled `--full-refresh`).
3. Migrate downstream BI dashboards and queries to `gross_amount`.
4. Remove `amount` later (or bump the model to **version 2** in Mesh/contracted environments).

## `--full-refresh`: When to Run It and How to Guard Against It

Passing `--full-refresh` overrides `is_incremental()` to `false`, causing dbt to rebuild incremental models (and seeds with schema changes) from scratch via `CREATE OR REPLACE TABLE`.

### When a Full Refresh Is Truly Needed

- **Historical logic changed**: A bug fix or updated `CASE` rule must recalculate every historical row, not just the last 3 days.
- **New column needs backfilling**: `append_new_columns` added the column with `NULL`s in history, and stakeholders need accurate historical values.
- **Data type change**: Switching `INT` to `STRING` or changing decimal precision requires recreating the Delta schema cleanly.
- **Target drift or corruption**: Upstream deletes or broken retries polluted the target table beyond a narrow lookback window.

### `--full-refresh` Flag vs `full_refresh` Config

You can lock giant tables against accidental wipes (or force a model to always rebuild) via `full_refresh: true | false` inside `config()`:

| Model Config (`full_refresh`) | CLI Run (no flag) | CLI Run (`--full-refresh`) |
| :--- | :--- | :--- |
| *(unset / default)* | Incremental | **Full refresh** |
| **`full_refresh: true`** | **Full refresh** (always) | **Full refresh** |
| **`full_refresh: false`** | Incremental | **Incremental** (ignores CLI flag!) |

```sql
-- Protect a 5-terabyte fact table from accidental CI or ad-hoc wipes
{{ config(
    materialized='incremental',
    full_refresh=false,
    on_schema_change='append_new_columns'
) }}
```

### Safe Commands for Selective Full Refreshes

Never run bare `dbt build --full-refresh` across an entire production project unless you genuinely intend to rebuild every unlocked model:

```bash
# BAD in production: wipes every unlocked incremental model and seed!
dbt build --full-refresh

# GOOD: target ONLY the specific model you intend to rebuild
dbt build --select fct_orders --full-refresh

# Safe on dbt v2.0+: snapshots automatically IGNORE --full-refresh
# so historical SCD Type 2 tables are never wiped accidentally
dbt build --select +fct_orders --full-refresh
```

> [!Tip]
> **Use `microbatch` or scoped backfills instead of giant full refreshes**: On multi-terabyte time-series models, `--full-refresh` can take hours and spike Photon DBUs. Running `--event-time-start` / `--event-time-end` on a `microbatch` model or cloning into `dev` first keeps rebuilds controlled and predictable.

## Blue-Green / Safe Production Full Refresh Pattern

When rebuilding a huge production Gold table that dashboards read continuously, remember that Delta Lake **`CREATE OR REPLACE TABLE`** swaps metadata atomically once the query finishes: readers continue seeing the previous table version while the rebuild executes. Still, test schema changes and row counts inside an isolated `dev` or `ci` schema first:

```bash
# 1. Verify schema and row count in dev/ci using --empty or small sample
dbt build --select fct_orders --full-refresh --target dev

# 2. Check compiled DDL inside target/run/
cat target/run/my_databricks_project/models/marts/finance/fct_orders.sql

# 3. Promote targeted rebuild to prod
dbt build --select fct_orders --full-refresh --target prod
```

## Common Schema-Change Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Leaving `on_schema_change: ignore` (default) | Added column silently missing from Gold table | Set `append_new_columns` or `fail` explicitly |
| Assuming `append_new_columns` backfills history | Dashboard shows `NULL` for old months | Backfill with `UPDATE`, `microbatch`, or `--full-refresh` |
| Removing columns with `sync_all_columns` without Delta column mapping | `ALTER TABLE DROP COLUMN` fails on Delta Lake | Enable `delta.columnMapping.mode = 'name'` or handle migration explicitly |
| Running `dbt build --full-refresh` without `--select` | Rebuilds every unlocked incremental table in prod | Always pair `--full-refresh` with `--select <model>` |
| Expecting `on_schema_change` to detect nested `STRUCT` edits or type changes | Silent mismatch or write failure | Run explicit migration or `--full-refresh` |

## Key Takeaways

- **Choose `on_schema_change` intentionally**: Use **`append_new_columns`** for additive evolution, **`fail`** for strict review gates, and **`sync_all_columns`** only when drops are intentional (with Delta column mapping enabled).
- **Remember the three gaps**: `on_schema_change` never backfills historical rows, ignores nested `STRUCT` field changes, and does not automatically migrate column data types.
- **Stay current on `dbt-databricks`**: Running on a SQL Warehouse or **DBR 12.2 LTS+** unlocks **`INSERT BY NAME`**, protecting against silent column-order corruption.
- **Guard expensive tables with `full_refresh: false`**: Always pair `--full-refresh` with `--select <model>` in production, and know that **dbt v2.0+** protects snapshots from `--full-refresh` automatically.
- **Stage renames safely**: Add the new column, backfill, migrate consumers, then drop the old column (or publish a new model version).

> [!Tip]
> **Set `+on_schema_change: fail` globally or per layer if you prefer explicit migrations**: Turning on `fail` forces PR authors to decide consciously between `append_new_columns`, a manual backfill, or a targeted `--full-refresh` before code hits production.
