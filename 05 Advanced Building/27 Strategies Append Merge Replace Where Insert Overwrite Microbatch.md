# Incremental Strategies on Databricks

Every incremental model needs two decisions: *which* rows to read (usually controlled by `is_incremental()` or `event_time`), and *how* Databricks writes those rows into the existing Delta table. The **`incremental_strategy`** config controls that write mechanism. `dbt-databricks` supports all six strategies: **`append`**, **`merge`**, **`replace_where`**, **`insert_overwrite`**, **`delete+insert`**, and **`microbatch`**.

## Complete Strategy Comparison Matrix

| Strategy | SQL Mechanism | Requires `unique_key`? | Handles Updates? | Idempotent on Retry? | Best Use Case |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`append`** | `INSERT INTO` | No | No | **No** (duplicates on retry) | Immutable event logs with upstream dedup |
| **`merge`** *(default)* | Delta `MERGE INTO` | Yes (recommended) | Yes | **Yes** | Mutable records (orders, CDC, users, late updates) |
| **`replace_where`** | Delta `INSERT INTO ... REPLACE WHERE` | No | Yes (within window) | **Yes** | Re-deriving a bounded date/time window (works great with liquid clustering) |
| **`insert_overwrite`** | Dynamic partition overwrite | No | Yes (whole partitions) | **Yes** | Legacy `partition_by` tables rebuilt by whole partition |
| **`delete+insert`** | `DELETE` matching keys + `INSERT INTO` | Yes | Yes | **Yes** | Replacing slices by key without full `MERGE` overhead |
| **`microbatch`** | Separate per-time-window queries (uses `replace_where` on Databricks) | No | Yes (per batch) | **Yes** | Huge time-series tables needing independent retries/backfills |

## 1. `append`: Fast, Immutable Inserts

**`append`** compiles straight to `INSERT INTO <table>` with zero matching, scanning, or locking against existing rows.

```sql
{{ config(
    materialized='incremental',
    incremental_strategy='append'
) }}

SELECT
    event_id,
    user_id,
    event_type,
    event_ts
FROM {{ ref('stg_app__events') }}

{% if is_incremental() %}
WHERE event_ts > (SELECT MAX(event_ts) FROM {{ this }})
{% endif %}
```

- **Strength**: Fastest possible write path; zero join cost against `{{ this }}`.
- **Risk**: Running the same batch twice inserts duplicate rows, and updates to older records are never captured. Avoid `append` if upstream jobs can emit late-arriving rows or retries overlap.

## 2. `merge` (Default): Atomic Upserts on Delta Lake

**`merge`** compiles to Delta Lake **`MERGE INTO`** matching on `unique_key` (single column string or list of columns for composite keys). Existing matching keys update; new keys insert.

```sql
{{ config(
    materialized='incremental',
    incremental_strategy='merge',
    unique_key='order_id',
    liquid_clustered_by=['order_date'],
    incremental_predicates=[
        "DBT_INTERNAL_DEST.order_date >= CURRENT_DATE() - 7"
    ],
    merge_update_columns=['order_status', 'order_amount_usd', 'updated_at']
) }}

SELECT
    order_id,
    customer_id,
    order_status,
    order_date,
    order_amount_usd,
    updated_at
FROM {{ ref('stg_app__orders') }}

{% if is_incremental() %}
WHERE updated_at >= (SELECT MAX(updated_at) - INTERVAL 3 DAYS FROM {{ this }})
{% endif %}

QUALIFY ROW_NUMBER() OVER (PARTITION BY order_id ORDER BY updated_at DESC) = 1
```

### Key `merge` Tuning Options on Databricks

- **`incremental_predicates`**: Restricts Delta Lake's target-table scan inside the `ON` clause (for example, `DBT_INTERNAL_DEST.order_date >= CURRENT_DATE() - 7`). Paired with `liquid_clustered_by`, Photon skips old Parquet files completely instead of scanning the entire table.
- **`merge_update_columns` / `merge_exclude_columns`**: Limits which columns update on `WHEN MATCHED` (for instance, keeping `created_at` immutable).
- **`skip_matched_step: true`**: Turns `merge` into insert-only deduplication (skips updating existing keys while still ignoring duplicates).
- **Duplicate key rule**: Always deduplicate incoming source rows on `unique_key` before merging, or Delta Lake fails with a multiple-source-row match error.

## 3. `replace_where`: Atomic Window Replacement

**`replace_where`** (specific to `dbt-databricks`) uses Delta Lake's atomic predicate replacement: `INSERT INTO <table> REPLACE WHERE <predicate> SELECT ...`. It drops and replaces *only* rows matching `incremental_predicates` inside a single atomic transaction, with **no `unique_key` join needed** and **no `partition_by` required** (pairs cleanly with **liquid clustering**!).

```sql
{{ config(
    materialized='incremental',
    incremental_strategy='replace_where',
    liquid_clustered_by=['event_date'],
    incremental_predicates=[
        "event_date >= DATE '" ~ var('run_start_date', '2026-12-20') ~ "'"
    ]
) }}

SELECT
    event_date,
    country_code,
    COUNT(*) AS event_count
FROM {{ ref('stg_app__events') }}
WHERE event_date >= DATE '{{ var("run_start_date", "2026-12-20") }}'
GROUP BY event_date, country_code
```

> [!Important]
> **Check `dbt-databricks` version for `replace_where` column matching**: `dbt-databricks` v1.11.6 and earlier insert by **column position**; v1.11.7 through v1.12.1 hit a syntax error with `incremental_predicates` on Databricks Runtime 12.2 to below 18.0. Use **`dbt-databricks` v1.12.2+** for reliable **by-name** matching.

## 4. `insert_overwrite`: Whole-Partition Replacement

**`insert_overwrite`** uses Spark/Databricks dynamic partition overwrite to replace every partition present in your `SELECT` output.

```sql
{{ config(
    materialized='incremental',
    incremental_strategy='insert_overwrite',
    partition_by=['event_date']
) }}

SELECT
    event_id,
    user_id,
    event_date
FROM {{ ref('stg_app__events') }}

{% if is_incremental() %}
WHERE event_date >= CURRENT_DATE() - 2
{% endif %}
```

> [!Important]
> **Missing `partition_by` wipes the entire table**: On `dbt-databricks`, if `insert_overwrite` is configured **without** `partition_by`, Databricks overwrites the **entire** target table with only the incoming rows. Use `replace_where` instead whenever a table uses liquid clustering rather than directory partitioning.

## 5. `delete+insert`: Key-Based Delete and Insert

**`delete+insert`** (supported on `dbt-databricks`) runs two steps: deletes rows in the target table matching incoming `unique_key` values, then inserts the incoming batch.

- **When it helps**: Useful when rewriting groups of child rows sharing a parent key (for example, deleting all line items for modified `order_id`s and inserting the fresh set of line items, even when an order shrinks from 5 items to 3 items).
- **Tradeoff vs `merge`**: Unlike `merge` (which leaves orphaned deleted child rows behind unless flagged), `delete+insert` cleans up removed child rows for every key present in the incoming batch.

## 6. `microbatch`: Time-Bounded Batch Processing

**`microbatch`** (introduced in dbt 1.9+, mature in dbt v1.12 and v2) splits large time-series incremental models into **independent per-window SQL queries** based on an **`event_time`** column. On **`dbt-databricks`**, microbatch executes each batch atomically using **`replace_where`** under the hood.

Instead of hand-writing `{% if is_incremental() %}` subqueries against `{{ this }}`, you declare `event_time` on upstream inputs and configure batch windows on the model:

### Step 1: Declare `event_time` on Upstream Inputs

```yaml
# models/staging/app/_app__models.yml
version: 2

models:
  - name: stg_app__events
    config:
      event_time: event_ts
```

*Without `event_time` on an upstream `ref()` or `source()`, dbt cannot auto-filter it and performs a full table scan on every single batch.*

### Step 2: Configure the Microbatch Model

```sql
-- models/marts/product/fct_daily_sessions.sql
{{ config(
    materialized='incremental',
    incremental_strategy='microbatch',
    event_time='session_started_at',
    begin='2026-01-01',
    batch_size='day',          # hour | day | month | year
    lookback=2,                # Reprocess previous 2 batches for late data
    concurrent_batches=true,   # Run independent batches in parallel
    liquid_clustered_by=['session_date']
) }}

SELECT
    session_id,
    user_id,
    CAST(event_ts AS DATE) AS session_date,
    event_ts AS session_started_at
FROM {{ ref('stg_app__events') }}
```

### Step 3: Targeted Backfills and Retries

Each batch is an independent, idempotent query covering one window (for example, `>= '2026-12-20 00:00:00' AND < '2026-12-21 00:00:00'`):

```bash
# Backfill an exact date range without touching other history
dbt build --select fct_daily_sessions \
  --event-time-start "2026-11-01" \
  --event-time-end "2026-11-15"

# Retry ONLY the batches that failed in the previous run
dbt retry
```

## Databricks Liquid Clustering Optimization Note

Whenever `liquid_clustered_by` is enabled on a Databricks model, `dbt-databricks` issues an automatic post-run `OPTIMIZE` statement. On high-frequency incremental or microbatch runs where **Predictive Optimization** already maintains managed Delta tables, skip that redundant step with:

```yaml
# Per model (config)
skip_optimize: true
```

Or run-wide via `DATABRICKS_SKIP_OPTIMIZE=true` (env var) / `--vars '{"databricks_skip_optimize": true}'`. Note that `liquid_clustered_by` and `auto_liquid_cluster` cannot be set on the same model.

## Strategy Decision Quick Guide

- **Strictly append-only, zero retries, no updates**: `append`
- **Rows update by ID (orders, users, CRM, CDC)**: `merge` + `incremental_predicates` + `liquid_clustered_by`
- **Rebuilding a rolling day/week slice on a liquid-clustered table**: `replace_where`
- **Replacing legacy directory-partitioned whole partitions**: `insert_overwrite` (with `partition_by`)
- **Replacing all child rows for changed parent IDs**: `delete+insert`
- **Massive time-series tables needing parallel backfills and batch retries**: `microbatch`

## Key Takeaways

- **`dbt-databricks` supports all six strategies**: `append`, `merge` (default), `replace_where`, `insert_overwrite`, `delete+insert`, and `microbatch`.
- **Keep `merge` fast with target pruning**: Pair `unique_key` deduplication (`QUALIFY ROW_NUMBER()`) with `incremental_predicates` and `liquid_clustered_by` so Photon avoids full-table scans.
- **Respect `replace_where` vs `insert_overwrite`**: Use `replace_where` (with `dbt-databricks` v1.12.2+) on liquid-clustered tables; never run `insert_overwrite` without `partition_by` or Databricks overwrites the whole table.
- **Adopt `microbatch` for giant time-series models**: Configure `event_time` on **every** upstream input (to avoid full scans per batch), then enjoy targeted `--event-time-start`/`--event-time-end` backfills and `dbt retry` per failed batch.
- **Watch automatic `OPTIMIZE` costs**: Use `skip_optimize: true` (or `DATABRICKS_SKIP_OPTIMIZE=true`) when Databricks Predictive Optimization already handles liquid-clustered Delta tables.

> [!Tip]
> **Prefer `replace_where` or `microbatch` over `merge` when you lack row-level updates outside a date window**: Dropping and atomically rewriting the last 2 to 3 days of data avoids expensive `unique_key` join shuffles in Delta Lake and runs cleanly even without a primary key.
