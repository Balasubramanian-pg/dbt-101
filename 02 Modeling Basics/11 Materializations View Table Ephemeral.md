# Materializations: view, table, and ephemeral

A **materialization** tells dbt how to persist (or inline) a model's `SELECT` statement inside Databricks. Every dbt model defaults to `view` unless you override it in `dbt_project.yml`, YAML property files, or a `{{ config(...) }}` block. Choosing well among the three foundational materializations (**`view`**, **`table`**, and **`ephemeral`**) balances build speed, storage cost, query latency, and debuggability.

## Side-by-Side Comparison

| Dimension | `view` (default) | `table` | `ephemeral` |
| :--- | :--- | :--- | :--- |
| **Object in Unity Catalog** | SQL View | Delta (or Iceberg) Table | None (CTE injected downstream) |
| **Data stored on disk** | No | Yes (full dataset) | No |
| **dbt build speed** | Very fast (metadata only) | Slower (computes and writes all rows) | Zero standalone build |
| **Downstream read speed** | Slower (recomputes every query) | Fast (reads stored Parquet/Delta files) | Depends on parent; recomputed per consumer |
| **Data freshness** | Always reflects latest upstream data | Reflects last dbt run | Always reflects latest upstream data |
| **Query directly in Databricks?** | Yes | Yes | No |
| **Typical dbt layer** | Staging (`stg_*`) | Marts (`fct_*`, `dim_*`) and shared `int_*` | Tiny, single-use `int_*` helpers |

## 1. `view`: Zero Storage, Recomputed on Every Read

A **view** stores only the SQL query definition inside Unity Catalog. Running `dbt run` compiles your model into:

```sql
CREATE OR REPLACE VIEW prod.silver.stg_stripe__payments AS (
    SELECT
        CAST(id AS STRING) AS payment_id,
        CAST(order_id AS STRING) AS order_id,
        TRY_CAST(amount AS DECIMAL(18, 2)) / 100.0 AS amount_usd,
        CAST(created_at AS TIMESTAMP) AS created_at
    FROM prod_bronze.stripe_raw.payments
    WHERE id IS NOT NULL
)
```

### Strengths and Tradeoffs

- **Strengths**: Builds in milliseconds, adds zero cloud storage cost, and immediately reflects new rows landed in upstream raw tables.
- **Tradeoffs**: Every downstream query or BI dashboard hit re-executes the full SQL logic. Chaining five or six complex views together (views on views on views) can cause slow dashboards, high Photon spend, or memory pressure on Databricks SQL Warehouses.
- **Best fit**: Lightweight **staging** models performing renaming, type casting, simple filtering, and column cleanup.

## 2. `table`: Stored Data for Fast Reads

A **table** materializes the query output physically in cloud storage as a **Delta Lake** table (by default) or a managed **Apache Iceberg** table. On Databricks, dbt emits an atomic `CREATE OR REPLACE TABLE` statement:

```sql
-- Model config (models/marts/finance/fct_orders.sql)
{{ config(
    materialized='table',
    file_format='delta',
    liquid_clustered_by=['order_date'],
    tblproperties={
        'delta.autoOptimize.optimizeWrite': 'true'
    }
) }}
```

Compiled Databricks DDL saved in `target/run/`:

```sql
CREATE OR REPLACE TABLE prod.gold.fct_orders
USING DELTA
CLUSTER BY (order_date)
TBLPROPERTIES (
    'delta.autoOptimize.optimizeWrite' = 'true'
)
AS (
    SELECT
        order_id,
        customer_id,
        order_date,
        total_paid_amount_usd
    FROM prod.silver.int_order_payments__pivoted
)
```

### Why `CREATE OR REPLACE TABLE` Matters on Delta Lake

Unlike naive `DROP TABLE` + `CREATE TABLE` workflows, `CREATE OR REPLACE TABLE` on Delta Lake updates the table atomically while preserving Unity Catalog grants, table history (time travel), and metadata. Readers never see an empty or half-written table during a refresh.

### Key Databricks Table Options

| Config Key | Purpose | Notes |
| :--- | :--- | :--- |
| `file_format` | Storage format (`delta` default, `iceberg` supported) | Delta enables time travel, Photon optimizations, and UC features |
| `liquid_clustered_by` | Emits `CLUSTER BY (col1, col2)` | Recommended by Databricks for all new Delta and managed Iceberg tables |
| `partition_by` | Legacy directory partitioning | **Cannot** be combined with `liquid_clustered_by` |
| `tblproperties` | Passes Delta/Iceberg table properties | Useful for auto-optimize, column mapping, or retention rules |
| `persist_docs` | Syncs YAML descriptions to UC comments | Keeps Databricks Explorer aligned with dbt docs |
| `databricks_tags` | Applies Unity Catalog governance tags | Helpful for cost tracking and PII classification |
| `location_root` | Creates an *external* table instead of UC managed | Omit unless required; UC managed tables unlock automatic optimization |

> [!Important]
> **Do not mix `liquid_clustered_by` and `partition_by`**: Databricks rejects table DDL that specifies both. Prefer **liquid clustering** (`CLUSTER BY` or `CLUSTER BY AUTO`) for new tables because clustering keys can evolve later without rewriting historical data.

### Strengths and Tradeoffs

- **Strengths**: Very fast BI reads, predictable dashboard latency, supports Delta optimizations and time travel, and isolates heavy compute to scheduled dbt runs rather than every user click.
- **Tradeoffs**: Consumes cloud storage and rebuilds the entire dataset from scratch on every run. For multi-hundred-million-row or multi-terabyte tables, full rebuilds waste Photon DBUs (switch those to `incremental` or `materialized_view`).
- **Best fit**: Gold **marts** (`fct_*`, `dim_*`) of small to medium size, plus computationally heavy or frequently reused **intermediate** models.

## 3. `ephemeral`: Invisible CTE Helpers

An **ephemeral** model creates **no object** in Unity Catalog. Whenever a downstream model writes `{{ ref('int_active_users') }}`, dbt wraps the ephemeral model's SQL inside a hidden Common Table Expression (`__dbt__cte__int_active_users`) and injects it directly into the downstream query.

**Model file** (`models/intermediate/int_active_users.sql`):

```sql
{{ config(materialized='ephemeral') }}

SELECT
    user_id,
    email
FROM {{ ref('stg_app__users') }}
WHERE is_active = true
```

**Downstream compiled SQL** (inside `target/compiled/` for `dim_customers`):

```sql
WITH __dbt__cte__int_active_users AS (
    SELECT
        user_id,
        email
    FROM prod.silver.stg_app__users
    WHERE is_active = true
)

SELECT
    u.user_id,
    u.email
FROM __dbt__cte__int_active_users AS u
```

### Strengths and Tradeoffs

- **Strengths**: Zero Unity Catalog clutter (no extra schemas full of tiny helper views), zero storage cost, and fast reuse of small SQL snippets inside the DAG.
- **Tradeoffs**: You cannot `SELECT` from the model directly inside Databricks SQL Editor, debugging deep ephemeral chains produces sprawling compiled SQL, and if three heavy marts reference the same ephemeral model, Databricks computes that logic **three separate times**.
- **Best fit**: Very small, focused transformations referenced by only one (or occasionally two) downstream models.

> [!Tip]
> **Remember config precedence**: Set layer defaults (`view` for `staging/`, `ephemeral` for `intermediate/`, `table` for `marts/`) once inside `dbt_project.yml`, then override only exceptions with `{{ config(materialized='...') }}` inside individual `.sql` files.

## Configuring Materializations in `dbt_project.yml`

```yaml
models:
  my_databricks_project:
    staging:
      +materialized: view
    intermediate:
      +materialized: ephemeral
    marts:
      +materialized: table
```

## When to Switch Materializations

Treat materialization choices as tunable levers rather than permanent decisions:

- **`view` to `table`**: Switch when downstream queries repeatedly scan the same view, dashboard load times degrade, or a staging model runs an expensive `QUALIFY ROW_NUMBER()` deduplication across millions of raw rows.
- **`ephemeral` to `table` (or `view`)**: Switch when an intermediate model grows complex, becomes referenced by two or more downstream marts, or needs to be inspected directly during debugging.
- **`table` to `view`**: Downgrade when a tiny table wastes job duration rebuilding data that rarely gets queried and runs cheaply as a view.
- **`table` to `incremental` / `materialized_view`**: Upgrade when a `table` rebuild takes too long or burns too many DBUs because only a small fraction of rows change each run.

## Preview: Specialized Databricks Materializations

Beyond the foundational three, `dbt-databricks` supports four additional materializations covered in later lessons:

| Materialization | Best Use Case |
| :--- | :--- |
| **`incremental`** | Append or `MERGE INTO` only new/changed rows on large Delta/Iceberg tables |
| **`materialized_view`** | Databricks-managed refreshes with optional schedules (`CREATE OR REFRESH MATERIALIZED VIEW`) |
| **`streaming_table`** | Continuous incremental file/event ingestion from Unity Catalog Volumes (`read_files`) |
| **`metric_view`** | Databricks Unity Catalog Metric Views defined with YAML (`WITH METRICS LANGUAGE YAML`) |

## Key Takeaways

- **Three core materializations cover most models**: `view` stores only SQL, `table` stores physical Delta/Iceberg data, and `ephemeral` vanishes into downstream CTEs.
- **Match materialization to query and rebuild patterns**: Use `view` for lightweight staging, `ephemeral` for small single-use helpers, and `table` for Gold marts and expensive shared intermediate models.
- **Leverage Delta Lake features on `table` models**: `CREATE OR REPLACE TABLE` swaps data atomically without dropping history or grants; prefer `liquid_clustered_by` over legacy `partition_by` for new tables.
- **Watch hidden recomputation**: Deeply nested `view` chains and widely reused `ephemeral` models force Databricks to repeat work on every downstream read.
- **Tune proactively**: Promote heavy `view` or `ephemeral` models to `table` as data grows, and move huge full-refresh tables to `incremental` or `materialized_view`.

> [!Tip]
> **Always inspect `target/run/` when tuning tables**: Checking the exact `CREATE OR REPLACE TABLE` or `VIEW` DDL generated in `target/run/` confirms that `CLUSTER BY`, `TBLPROPERTIES`, and Unity Catalog catalog/schema names compiled exactly as intended.
