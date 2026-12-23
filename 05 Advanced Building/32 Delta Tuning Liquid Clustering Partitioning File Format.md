# Delta Tuning: Liquid Clustering, Partitioning, and File Formats

On Databricks, SQL logic is only half the performance story. How dbt lays out your **Delta Lake** or **Apache Iceberg** files in cloud storage determines whether a Photon query skips 98% of files in milliseconds or scans terabytes unnecessarily. `dbt-databricks` exposes physical layout controls directly inside model configs: **`liquid_clustered_by`**, **`auto_liquid_cluster`**, **`partition_by`**, **`zorder`**, **`file_format`**, **`skip_optimize`**, and **`tblproperties`**.

## Layout Options Side by Side

| Strategy | dbt Config Key | Compiled Databricks SQL | Can Evolve Keys Without Rewriting? | Databricks Recommendation |
| :--- | :--- | :--- | :--- | :--- |
| **Automatic liquid clustering** | `auto_liquid_cluster: true` | `CLUSTER BY AUTO` | Yes (Databricks adapts automatically) | **Preferred default** for UC managed tables with Predictive Optimization |
| **Manual liquid clustering** | `liquid_clustered_by: [col1, col2]` | `CLUSTER BY (col1, col2)` | Yes (up to 4 keys) | **Recommended** for all new tables with known hot filter/merge keys |
| **Partitioning** *(legacy)* | `partition_by: [col]` | `PARTITIONED BY (col)` | No (requires full table rewrite) | Only for legacy `insert_overwrite` or very low-cardinality fixed boundaries |
| **Z-ordering** *(legacy)* | `zorder: [col1, col2]` | `OPTIMIZE ... ZORDER BY (...)` | Only via manual rewrite per partition | Replaced by liquid clustering on new tables |
| **Bucketing** *(legacy Hive)* | `clustered_by` + `buckets` | `CLUSTERED BY ... INTO N BUCKETS` | No | Rare; mostly legacy Spark compatibility |

> [!Important]
> **Liquid clustering is incompatible with partitioning and Z-order**: Do not mix `liquid_clustered_by` (or `auto_liquid_cluster`) with `partition_by` or `zorder` on the same table. Likewise, do not set both `liquid_clustered_by` and `auto_liquid_cluster` simultaneously.

## 1. Liquid Clustering (`liquid_clustered_by`)

**Liquid clustering** replaces both Hive-style directory partitioning and `ZORDER`. It organizes rows with similar key values into the same Parquet files so Databricks **data skipping** prunes irrelevant files automatically, while letting you change clustering keys later without rewriting existing data.

Liquid clustering is generally available on **Delta Lake** (DBR 15.4 LTS+) and **managed Apache Iceberg** (DBR 16.4 LTS+), and also applies to **materialized views** and **streaming tables**.

```sql
-- models/marts/finance/fct_orders.sql
{{ config(
    materialized='incremental',
    incremental_strategy='merge',
    unique_key='order_id',
    file_format='delta',
    liquid_clustered_by=['order_date', 'customer_id'],
    incremental_predicates=[
        "DBT_INTERNAL_DEST.order_date >= CURRENT_DATE() - 7"
    ]
) }}

SELECT
    order_id,
    customer_id,
    order_date,
    order_amount_usd,
    updated_at
FROM {{ ref('stg_app__orders') }}

{% if is_incremental() %}
WHERE updated_at >= (SELECT MAX(updated_at) - INTERVAL 3 DAYS FROM {{ this }})
{% endif %}
```

### Choosing Good Clustering Keys (Max 4 Keys)

- **Align with query filters and `MERGE` joins**: Include columns that appear most often in `WHERE` clauses, `GROUP BY`s, and `unique_key` / `incremental_predicates` so **dynamic file pruning** keeps incremental writes tight.
- **Put the primary access key first**: You can specify up to four clustering keys. Avoid putting an ultra-high-cardinality ID before a broad date filter if most queries slice by date first.
- **Ensure data-skipping statistics exist**: Clustering keys must have file statistics collected. By default, external tables collect statistics only on the **first 32 columns** (managed tables with Predictive Optimization collect stats on frequently queried columns beyond 32 automatically). Keep key columns near the front of your `SELECT` or set `delta.dataSkippingStatsColumns` in `tblproperties`.

## 2. Automatic Liquid Clustering (`auto_liquid_cluster`)

With **`auto_liquid_cluster: true`**, Databricks analyzes your table's historical query workload and chooses (and evolves) the best clustering keys asynchronously using **Predictive Optimization**.

```sql
{{ config(
    materialized='table',
    file_format='delta',
    auto_liquid_cluster=true
) }}
```

Requirements for `CLUSTER BY AUTO`:
- **Unity Catalog managed Delta table** on **DBR 15.4 LTS+** (or **managed Apache Iceberg v3** on **DBR 18 LTS+**).
- **Predictive Optimization** enabled on the catalog/schema.
- Databricks adjusts keys only when predicted data-skipping savings outweigh clustering costs, so tiny or rarely queried tables may remain unclustered.

## 3. Controlling Post-Run `OPTIMIZE` (`skip_optimize`)

When `liquid_clustered_by` or `zorder` is configured, `dbt-databricks` issues a synchronous post-materialization **`OPTIMIZE`** statement after every model run. On high-frequency incremental runs where **Predictive Optimization** already compacts and clusters files asynchronously, that extra synchronous `OPTIMIZE` slows down dbt jobs and adds warehouse cost.

Disable it cleanly while keeping the `CLUSTER BY` definition intact:

```yaml
# Option A: per model (available since dbt-databricks 1.12.2)
skip_optimize: true
```

```bash
# Option B: run-wide via environment variable or CLI var
export DATABRICKS_SKIP_OPTIMIZE=true
dbt build --select fct_orders

# Or via --vars
dbt run --select fct_orders --vars "{'databricks_skip_optimize': true}"
```

*(Note: In newer `dbt-databricks` 1.13+ / Fusion changes, `auto_liquid_cluster: true` alone skips synchronous post-run `OPTIMIZE` automatically because Predictive Optimization handles it asynchronously.)*

## 4. Legacy `partition_by` and `zorder` (When You Still See Them)

Prefer liquid clustering for all new tables. Understand legacy partitioning and Z-ordering mainly when maintaining older tables:

- **`partition_by`**: Creates physical storage directories per value. Only safe for **low-cardinality** keys where every partition holds substantial data (avoid high-cardinality IDs or timestamps, which cause the *small-file problem*). Required if a legacy incremental model uses `incremental_strategy='insert_overwrite'`.
- **`zorder`**: Co-locates high-cardinality columns inside existing partitions via `OPTIMIZE ... ZORDER BY (...)`. Cannot combine files across partition boundaries and cannot Z-order a partitioned column.

## 5. `file_format`, Delta Lake, Apache Iceberg, and UniForm

**Delta Lake** (`file_format='delta'`) is the default format in `dbt-databricks` and unlocks full Photon, time travel, deletion vectors, and liquid clustering features.

When integrating with open **Apache Iceberg** ecosystems, notice the exact difference between **dbt-databricks (v1)** and **dbt v2**:

| Configuration Goal | `dbt-databricks` (v1) | dbt v2 (Fusion Engine) |
| :--- | :--- | :--- |
| **Standard Delta table** | `file_format: 'delta'` | `file_format: 'delta'` |
| **Managed Apache Iceberg** | Set `use_managed_iceberg` behavior flag (`file_format` stays `'delta'` when `table_format: 'iceberg'`) | Managed Iceberg uses `file_format: 'parquet'` |
| **UniForm (Delta + Iceberg reads)** | `use_uniform` is **not yet supported** (logs warning and ignores) | Supports `use_uniform` config |

For managed Iceberg v3 tables on **DBR 18 LTS+**, Databricks supports deletion vectors, row tracking, row-level concurrency, and automatic liquid clustering.

## 6. High-Leverage `tblproperties` and `compression`

Pass Delta Lake or Iceberg table properties through `tblproperties` (and optional compression codec such as `compression: 'zstd'`):

```sql
{{ config(
    materialized='table',
    file_format='delta',
    compression='zstd',
    liquid_clustered_by=['order_date'],
    tblproperties={
        'delta.autoOptimize.optimizeWrite': 'true',
        'delta.enableDeletionVectors': 'true',
        'delta.enableChangeDataFeed': 'true',
        'delta.dataSkippingStatsColumns': 'order_date,customer_id,order_status'
    }
) }}
```

| Table Property | What It Enables |
| :--- | :--- |
| **`delta.autoOptimize.optimizeWrite`** | Coalesces tiny output files during writes automatically |
| **`delta.enableDeletionVectors`** | Speeds up `MERGE`, `UPDATE`, and `DELETE` by marking deleted rows without rewriting whole Parquet files immediately |
| **`delta.enableChangeDataFeed`** | Records row-level insert/update/delete changes for downstream CDC consumers |
| **`delta.dataSkippingStatsColumns`** | Explicitly picks columns for min/max data-skipping stats (supersedes `delta.dataSkippingNumIndexedCols`) |
| **`delta.columnMapping.mode`** | Set to `'name'` (with reader/writer protocol versions) when `sync_all_columns` needs to drop columns |
| **`delta.deletedFileRetentionDuration`** | Controls Delta time-travel / `VACUUM` retention window (default 7 days) |

> [!Tip]
> **Keep small lookup tables simple**: Adding `liquid_clustered_by` or custom `tblproperties` to a 500-row dimension table adds metadata overhead without meaningful read speedups. Save tuning for large Silver/Gold tables (typically tens of millions of rows and up).

## Practical Delta Tuning Checklist

- **Start managed Delta tables with `auto_liquid_cluster: true`** when Predictive Optimization is enabled and query patterns vary.
- **Switch to explicit `liquid_clustered_by`** (up to 4 keys) when you know exact hot filter columns or want tight `MERGE INTO` dynamic file pruning.
- **Add `skip_optimize: true`** (or `DATABRICKS_SKIP_OPTIMIZE=true`) on frequent incremental runs when Predictive Optimization already handles compaction.
- **Use `zstd` compression** for solid storage savings with fast Photon decompression.
- **Avoid legacy `partition_by` + `zorder`** on new tables unless an external consumer specifically requires directory partitioning.

## Key Takeaways

- **Liquid clustering is the modern Databricks default**: It replaces both legacy partitioning and `ZORDER`, supports up to 4 evolving keys without rewriting history, and works across Delta Lake, managed Iceberg, materialized views, and streaming tables.
- **Leverage `auto_liquid_cluster: true` with Predictive Optimization**: Let Databricks pick and evolve clustering keys automatically on UC managed tables (DBR 15.4 LTS+ for Delta; DBR 18 LTS+ for Iceberg v3).
- **Tune incremental `MERGE` with matching keys**: Align `liquid_clustered_by` with `incremental_predicates` and `unique_key` so dynamic file pruning minimizes touched files.
- **Control post-run `OPTIMIZE` spend**: Use `skip_optimize: true` (dbt-databricks 1.12.2+) or `DATABRICKS_SKIP_OPTIMIZE=true` when asynchronous Predictive Optimization already compacts your tables.
- **Know Delta vs Iceberg config rules**: Default to `file_format: 'delta'`, check `use_managed_iceberg` vs `use_uniform` differences across `dbt-databricks` and dbt v2, and configure `delta.dataSkippingStatsColumns` when filtering past column 32 on external tables.

> [!Tip]
> **Measure file pruning in `system.query.history`**: After adding `liquid_clustered_by` or `incremental_predicates`, compare files scanned vs files pruned in Databricks query history to prove your layout change actually cut I/O instead of tuning blindly.
