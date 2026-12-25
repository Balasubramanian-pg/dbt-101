# Materialized Views and Streaming Tables on Databricks

Standard dbt `table` and `incremental` models put *you* in charge of refresh logic (`is_incremental()`, watermarks, lookback windows, and `MERGE INTO`). On Databricks, **`materialized_view`** and **`streaming_table`** shift that burden to Databricks **Lakeflow** pipelines directly inside Unity Catalog: you write plain `SELECT` SQL, and Databricks manages incremental refresh tracking, file checkpointing, and optional automated scheduling automatically.

> [!Important]
> **Unity Catalog and Serverless SQL Warehouse required**: Both `materialized_view` and `streaming_table` require a **Unity Catalog-enabled** workspace running on a **Serverless SQL Warehouse** (they do not run on Hive metastore or Classic SQL Warehouses).

## Comparing `table`, `incremental`, `materialized_view`, and `streaming_table`

| Dimension | `table` | `incremental` | `materialized_view` | `streaming_table` |
| :--- | :--- | :--- | :--- | :--- |
| **Who owns incremental logic?** | Full rebuild every run | **You** (`is_incremental()`, `unique_key`) | **Databricks** (automatic) | **Databricks** (checkpointed stream) |
| **Adapter availability** | Built-in | Built-in | Built-in (`dbt`) | `dbt-databricks` adapter |
| **Compiled SQL DDL** | `CREATE OR REPLACE TABLE` | `MERGE INTO` / `REPLACE WHERE` / etc. | `CREATE OR REFRESH MATERIALIZED VIEW` | `CREATE OR REFRESH STREAMING TABLE` |
| **Input types** | Batch `ref()` / `source()` | Batch `ref()` / `source()` | Batch `ref()` / `source()` | **Append-only** `STREAM read_files()` or `STREAM(source)` |
| **Supports `is_incremental()`?** | No | Yes | **No** | **No** |
| **Supports Databricks `schedule:`?** | No | No | Yes (`cron`, `every`, `on_update`) | Yes (`cron`, `every`, `on_update`) |
| **Typical Medallion layer** | Gold / Silver | Silver / Gold (mutable) | **Gold aggregations / BI marts** | **Bronze ingestion** (cloud files / events) |

## 1. `materialized_view`: Automated Incremental Refresh for BI

A **materialized view** precomputes and physically stores query results inside Unity Catalog, just like a table, while tracking upstream changes so refreshes recompute *only* affected rows whenever Databricks determines the query is incrementally refreshable.

```sql
-- models/marts/finance/fct_daily_revenue.sql
{{ config(
    materialized='materialized_view',
    liquid_clustered_by=['order_date'],
    on_configuration_change='apply',
    schedule={
        'on_update': true,
        'at_most_every': '15 MINUTES'
    },
    tblproperties={
        'pipelines.autoOptimize.managed': 'true'
    }
) }}

SELECT
    order_date,
    region,
    COUNT(order_id) AS order_count,
    SUM(order_amount_usd) AS gross_revenue_usd
FROM {{ ref('fct_orders') }}
GROUP BY order_date, region
```

### Key Characteristics of Materialized Views

- **Plain SQL, zero boilerplate**: Write the full logical `SELECT` query without `{% if is_incremental() %}`, `unique_key`, or lookback filters.
- **Built for aggregations and joins**: Ideal for dashboard-facing Gold summaries (`GROUP BY`, rollups, expensive joins) where dashboards need fast reads and fresh data.
- **No `unique_key` or `is_incremental()`**: Databricks handles state tracking internally.
- **Query change detection**: If compiled SQL changes compared to the live object in Databricks, dbt executes your configured `on_configuration_change` policy.

## 2. `streaming_table`: Checkpointed Incremental Ingestion in the DAG

A **streaming table** (provided by `dbt-databricks`) brings **Auto Loader** and incremental event ingestion straight into your dbt DAG. It remembers exactly which cloud files or append-only Delta rows have already been ingested via internal checkpoints, ensuring **exactly-once** processing without reprocessing history.

### Pattern A: Ingesting Raw Files From a Unity Catalog Volume (`read_files`)

```sql
-- models/staging/events/bronze_airline_trips.sql
{{ config(
    materialized='streaming_table',
    on_configuration_change='apply',
    schedule={
        'every': '2 HOURS'
    }
) }}

SELECT
    *,
    _metadata.file_modification_time AS file_modification_time,
    CURRENT_TIMESTAMP() AS ingested_at
FROM STREAM read_files(
    '/Volumes/prod_bronze/raw_landing/airline_trips',
    format => 'json'
)
```

Notice the **`STREAM`** keyword before `read_files(...)`: it tells Databricks to treat the directory incrementally as new files arrive instead of running a one-time batch read. Passing the path via `var()` lets `dev` and `prod` read separate landing Volumes.

### Pattern B: Streaming From an Append-Only Source Table

You can also stream rows incrementally from an append-only Unity Catalog Delta table:

```sql
{{ config(materialized='streaming_table') }}

SELECT
    event_id,
    user_id,
    event_payload,
    event_ts
FROM STREAM({{ source('raw_kafka', 'events_append') }})
```

> [!Important]
> **Streaming tables require append-only inputs**: Do not use `streaming_table` for complex joins over mutable updated tables or heavy aggregations. Ingest raw files/events in a `streaming_table`, then transform and aggregate downstream using `incremental`, `table`, or `materialized_view`.

## Automated Refresh Schedules (`schedule:` Config)

Both `materialized_view` and `streaming_table` accept a `schedule:` dictionary so Databricks can refresh objects automatically. `dbt-databricks` supports three schedule modes:

| Mode | Config Syntax | Version | Behavior on Subsequent `dbt run` |
| :--- | :--- | :--- | :--- |
| **`cron`** | `schedule: { 'cron': '0 0 * * * ?', 'time_zone_value': 'UTC' }` | All | dbt **triggers a manual refresh** on every run |
| **`every`** | `schedule: { 'every': '2 HOURS' }` (`HOURS`, `DAYS`, `WEEKS`) | v1.12+ | Databricks auto-manages; dbt skips manual refresh on no-op re-runs |
| **`on_update`** | `schedule: { 'on_update': true, 'at_most_every': '15 MINUTES' }` *(min 60s)* | v1.12+ | Refreshes automatically when upstream data changes; dbt skips redundant manual refresh |

*Schedule reset gotcha:* If a schedule already exists in Databricks and your dbt model omits `schedule:`, the next run resets that object back to **manual** refresh (when `on_configuration_change` is `apply`).

## Handling Config Drift (`on_configuration_change`)

When you edit `schedule`, `partition_by`, `tblproperties`, or query SQL on an existing materialized view or streaming table, `on_configuration_change` (`apply`, `continue`, or `fail`) controls dbt's response:

| Materialization | Drop & Recreate Required? | What dbt Detects |
| :--- | :--- | :--- |
| **`materialized_view`** | **Yes**, for all changes **except** `schedule` updates (Databricks SQL API limitation) | Query changes + schema/config changes |
| **`streaming_table`** | **Only** when `partition_by` changes (`CREATE OR REFRESH` + `ALTER` handles everything else) | Config/schedule changes (**does not** auto-detect query SQL edits) |

Running `dbt run --full-refresh` on a streaming table resets its checkpoint and re-ingests **all** source files from scratch, so ensure raw files are retained in cloud storage before forcing a full refresh.

*(Governance bonus: `row_filter` for Unity Catalog row-level security is supported on `table`, `incremental`, `materialized_view`, and `streaming_table` starting in `dbt-databricks` v1.12+.)*

## Modern Lakehouse Pattern: Combining Both in One DAG

A single dbt project can seamlessly chain Bronze ingestion, Silver cleaning, and Gold BI delivery together:

```text
UC Volume (/Volumes/prod_bronze/raw/events)
                |
                v
    streaming_table: bronze_events        (Auto Loader via STREAM read_files)
                |
                v
    view / incremental: stg_events        (clean, cast, deduplicate)
                |
                v
    materialized_view: fct_daily_events   (scheduled Gold rollup for BI)
                |
                v
    Databricks AI/BI Dashboard / Genie
```

Because both objects are standard dbt DAG nodes, `data_tests:`, `persist_docs`, Unity Catalog comments, lineage, and `exposures:` work across them just like normal tables.

## Practical Gotchas and Best Practices

| Gotcha | Why It Matters | Better Approach |
| :--- | :--- | :--- |
| **Dual scheduling** (both `schedule:` and aggressive dbt job triggers) | Duplicate refreshes waste Serverless DBUs | Pick **one** refresh owner per model (`every`/`on_update` vs dbt orchestrator) |
| **Dropping `schedule:` from a dev run** | Resets existing schedule to manual if `on_configuration_change: apply` | Keep `schedule:` configured via `target.name == 'prod'` or skip scheduling in dev |
| **Editing `streaming_table` SQL logic** | Query changes are not auto-detected by `on_configuration_change` | Test edits in dev and carefully plan checkpoint rebuilds if needed |
| **Using `materialized_view` on Classic warehouse** | Fails DDL execution | Point `profiles.yml` at a **Serverless SQL Warehouse** |
| **Keeping `cron` in dev environments** | Forgotten dev MVs refresh forever on a schedule and burn DBUs | Set `schedule` **only** when `target.name == 'prod'` |

## Key Takeaways

- **Let Databricks manage incremental state**: **`materialized_view`** automates incremental refresh for aggregations and BI marts, while **`streaming_table`** (via `dbt-databricks`) brings checkpointed Auto Loader file/event ingestion into the dbt DAG.
- **Check platform requirements first**: Both require **Unity Catalog** and a **Serverless SQL Warehouse**.
- **Choose the right `schedule:` mode**: `cron` triggers manual refreshes on every dbt run; v1.12+'s **`every`** and **`on_update`** let Databricks auto-manage refreshes without redundant dbt triggers.
- **Understand recreate behavior**: Materialized views drop and recreate on non-schedule changes, whereas streaming tables recreate only when `partition_by` changes and do not auto-detect query edits.
- **Protect dev spend**: Only attach automated `schedule:` configs when `target.name == 'prod'` so developer sandbox models never refresh endlessly in the background.

> [!Tip]
> **Gate `schedule:` to production only**: Wrap `schedule` in Jinja (`schedule={'on_update': true, 'at_most_every': '15 MINUTES'} if target.name == 'prod' else none`) so developers can iterate on materialized views and streaming tables manually without leaving recurring background refresh jobs running in `dev`.
