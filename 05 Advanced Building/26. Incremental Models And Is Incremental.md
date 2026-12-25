# Incremental Models and is_incremental()

Rebuilding a `table` model from scratch works cleanly at a few million rows, yet becomes slow and expensive once fact tables reach hundreds of millions or billions of rows. An **incremental model** solves this by building the full Delta table once and then transforming and writing **only new or changed rows** on every subsequent run, cutting Databricks compute time and DBU spend dramatically.

For example, in an October 2026 Databricks engineering case study, IFCO retired nightly full refreshes in favor of tuned dbt incremental models with liquid clustering and cut core job runtime by **over 60%**.

## When to Use `table` vs `incremental`

Do not make every model incremental by default; incremental models trade extra complexity (keys, watermarks, late-arriving data, schema drift) for compute savings.

| Dimension | `materialized='table'` | `materialized='incremental'` |
| :--- | :--- | :--- |
| **Compute per run** | Recomputes **100%** of rows | Computes **only changed/new** rows |
| **Complexity** | Low (stateless, always exact) | Higher (needs watermark, dedup, strategy, schema rules) |
| **Handles hard deletes easily?** | Yes (dropped upstream rows disappear) | Requires explicit soft-delete flags or periodic reconciliation |
| **Late-arriving / backdated rows** | Automatically included | Needs lookback window or `microbatch` |
| **Best fit** | Small/medium tables or fast rebuilds (under ~2 minutes) | Large event logs, orders, CDC tables, and slow multi-minute rebuilds |

## How `is_incremental()` Works

The Jinja macro **`is_incremental()`** tells your SQL query whether to read the **entire** upstream history or **only** a slice of recent rows. It returns `true` **only when all four conditions hold**:

1. The target relation (`{{ this }}`) **already exists** in Databricks.
2. The existing relation is a **table** (not a view).
3. The model is configured with `materialized='incremental'`.
4. The run was **not** invoked with `--full-refresh`.

```text
Run 1 (table does not exist yet) OR --full-refresh:
    is_incremental() == false
    --> Scans full upstream history
    --> Executes: CREATE OR REPLACE TABLE ... USING DELTA AS (<SELECT>)

Run 2+ (Delta table already exists, no --full-refresh):
    is_incremental() == true
    --> Applies {% if is_incremental() %} filter against {{ this }}
    --> Executes strategy (e.g., MERGE INTO, INSERT INTO, REPLACE WHERE)
```

> [!Important]
> **`is_incremental()` does NOT filter data automatically**: Setting `materialized='incremental'` alone still scans the entire upstream table on every run unless you add an `{% if is_incremental() %}` `WHERE` clause filtering down to new or updated rows.

## Complete Incremental Model Example on Databricks

Below is a production-ready incremental fact table using Delta `merge`, liquid clustering for fast file pruning, safe source deduplication, schema drift handling, and a 3-day lookback window:

```sql
-- models/marts/finance/fct_orders.sql
-- Grain: one row per order_id

{{ config(
    materialized='incremental',
    incremental_strategy='merge',
    unique_key='order_id',
    file_format='delta',
    liquid_clustered_by=['order_date'],
    on_schema_change='append_new_columns'
) }}

WITH incoming_orders AS (
    SELECT
        order_id,
        customer_id,
        order_status,
        order_date,
        order_amount_usd,
        updated_at
    FROM {{ ref('stg_app_db__orders') }}

    {% if is_incremental() %}
    -- Lookback window catches late-arriving or updated records safely
    WHERE updated_at >= (
        SELECT MAX(updated_at) - INTERVAL {{ var('lookback_days', 3) }} DAYS
        FROM {{ this }}
    )
    {% endif %}
),

-- Deduplicate incoming batch so Delta MERGE INTO never fails on duplicate keys
deduped AS (
    SELECT
        order_id,
        customer_id,
        order_status,
        order_date,
        order_amount_usd,
        updated_at
    FROM incoming_orders
    QUALIFY ROW_NUMBER() OVER (
        PARTITION BY order_id
        ORDER BY updated_at DESC
    ) = 1
)

SELECT
    order_id,
    customer_id,
    order_status,
    order_date,
    order_amount_usd,
    updated_at
FROM deduped
```

### What `target/run/` Executes on Run 2+

When `is_incremental()` is `true`, `dbt-databricks` stages the filtered rows into a temporary view and executes a Delta `MERGE INTO` statement matching on `unique_key`:

```sql
MERGE INTO prod.gold.fct_orders AS DBT_INTERNAL_DEST
USING fct_orders__dbt_tmp AS DBT_INTERNAL_SOURCE
ON DBT_INTERNAL_DEST.order_id = DBT_INTERNAL_SOURCE.order_id
WHEN MATCHED THEN UPDATE SET *
WHEN NOT MATCHED THEN INSERT *
```

*(Note: For composite natural keys, pass a list such as `unique_key=['tenant_id', 'order_id']`, or generate one deterministic hashed column using `dbt_utils.generate_surrogate_key`.)*

## Late-Arriving Data and Safe Lookback Windows

A strict filter such as `WHERE updated_at > (SELECT MAX(updated_at) FROM {{ this }})` silently drops records that arrive out of order (for example, mobile offline events synced 6 hours late or delayed Fivetran batches).

Two habits keep incremental tables accurate:

- **Subtract a lookback window** (such as 1 to 7 days using `INTERVAL {{ var('lookback_days', 3) }} DAYS`) and pair it with an **idempotent** strategy (`merge`, `insert_overwrite`, `replace_where`, or `delete+insert`) so overlapping rows overwrite cleanly without creating duplicates.
- **Filter on ingestion/modification time (`updated_at`, `_fivetran_synced`)** rather than immutable creation time (`created_at`), otherwise status updates on older orders (`pending` -> `refunded`) are never picked up.

## Quick Map of Databricks Incremental Strategies

`dbt-databricks` supports all six incremental strategies so you can match the write pattern to how data arrives:

| Strategy | Write Mechanism | Best Used When |
| :--- | :--- | :--- |
| **`merge`** (default) | Delta `MERGE INTO` on `unique_key` | Existing rows update in place (orders, CDC, dimensions) |
| **`append`** | `INSERT INTO` (no dedup) | Strictly immutable append-only event streams with upstream idempotency |
| **`insert_overwrite`** | Overwrites touched partitions | Queries return complete partitions (e.g., daily partition rebuilds) |
| **`replace_where`** | Delta atomic `REPLACE WHERE` | Re-deriving a narrow time window cleanly each run |
| **`delete+insert`** | Deletes matching keys, then inserts | Replacing records cleanly by key or key subset |
| **`microbatch`** | Processes time-windowed batches | Massive time-series datasets needing independent retries/backfills |

## Handling Schema Changes and `--full-refresh`

Over time, upstream models add, drop, or re-type columns. Set **`on_schema_change`** deliberately:

- **`ignore`** *(default)*: New columns in SQL are ignored silently until `--full-refresh`.
- **`fail`**: Stops the run immediately when source and target schemas diverge (safest for strict governance).
- **`append_new_columns`**: Adds newly introduced columns to the target Delta table (old rows receive `NULL`).
- **`sync_all_columns`**: Adds new columns and drops removed ones (use cautiously).

### Using (and Guarding Against) `--full-refresh`

Rebuild an incremental model from scratch whenever historical transformation logic changes or you need to backfill an old column:

```bash
dbt build --select fct_orders --full-refresh
```

For massive multi-terabyte tables where an accidental `--full-refresh` would burn thousands of DBUs, lock the model inside `config()` with **`full_refresh: false`** so it requires an explicit code change before wiping.

## Common Incremental Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Duplicate `unique_key` rows in incoming batch | Delta `MERGE INTO` throws duplicate source key error | Deduplicate with `QUALIFY ROW_NUMBER() ... = 1` |
| Omitting `{% if is_incremental() %}` filter | Model still scans 100% of upstream history every run | Filter using `{{ this }}` watermark + lookback window |
| Filtering on `created_at` instead of `updated_at` | Updates/refunds on older orders never sync | Filter on mutable `updated_at` or ingestion timestamp |
| Using `append` on mutable or re-runnable jobs | Silent duplicate rows after retries | Switch to `merge`, `replace_where`, or `delete+insert` |
| Filtering with `>` and zero lookback | Late-arriving rows permanently skipped | Subtract a safe lookback interval (`var('lookback_days', 3)`) |
| Missing clustering on `unique_key` or date | `MERGE INTO` scans entire Delta table on every run | Configure `liquid_clustered_by` (or `AUTO`) so Photon prunes files |

## Key Takeaways

- **Incremental models trade simplicity for scale**: Keep small, fast tables as `table`; switch large tables to `incremental` once full rebuilds become slow or expensive on Databricks.
- **Know the four triggers of `is_incremental()`**: It is `true` only when `{{ this }}` exists, is a table, is configured as `incremental`, and `--full-refresh` is not set.
- **Always filter + deduplicate + look back**: Combine an `{% if is_incremental() %}` filter on `updated_at`, a small lookback window for late arrivals, and `QUALIFY ROW_NUMBER()` so Delta `MERGE INTO` never fails on duplicate source keys.
- **Match `on_schema_change` and strategy to your data**: Use `append_new_columns` or `fail` for predictable schema evolution, and pick `merge`, `append`, `insert_overwrite`, `replace_where`, `delete+insert`, or `microbatch` based on arrival patterns.
- **Protect huge tables**: Set `full_refresh: false` on multi-terabyte tables to prevent accidental costly wipes, and add `liquid_clustered_by` so Delta `MERGE INTO` prunes files efficiently.

> [!Tip]
> **Test both paths before shipping**: Always run an incremental model at least **twice** in dev (`dbt build --select fct_orders --full-refresh` followed immediately by `dbt build --select fct_orders`), and add a dbt unit test overriding `is_incremental: true` with `input: this` to confirm the incremental branch works cleanly.
