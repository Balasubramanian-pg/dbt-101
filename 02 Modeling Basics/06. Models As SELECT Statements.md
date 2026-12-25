# Models as SELECT Statements

In dbt, a **model** is a single `.sql` file inside `models/` containing one `SELECT` statement (optionally preceded by a `WITH` clause and Jinja config/logic). You describe *what* the output dataset looks like; dbt wraps that `SELECT` in the right Databricks DDL or DML (`CREATE OR REPLACE VIEW`, `CREATE OR REPLACE TABLE`, `MERGE INTO`, and so on) automatically.

## The Core Rule: One File, One Model, One `SELECT`

When you write standard Databricks notebooks or SQL scripts, you usually mix procedural DDL and DML together (`DROP TABLE`, `CREATE TABLE`, `INSERT INTO`, `USE CATALOG`). dbt removes all of that boilerplate from your transformation logic:

- **Filename = model name**: `models/marts/sales/fct_orders.sql` defines a model named `fct_orders`.
- **Global uniqueness**: Every model name must be unique across your entire dbt project, even if two files sit in different subfolders (unless using model versions).
- **Target relation**: By default, dbt creates `<target.catalog>.<resolved_schema>.<filename>` in Unity Catalog (you can decouple the physical table name using `alias='custom_name'`).
- **One logical dataset per file**: Each model outputs one clean, well-defined *grain* (for example, one row per `order_id`, or one row per `customer_id` per `date`).

## Anatomy of a Well-Structured dbt SQL Model

The standard dbt SQL style organizes every model into four clear sections from top to bottom:

1. **Config block** (optional): Overrides folder defaults from `dbt_project.yml`.
2. **Import CTEs**: One CTE per `{{ source() }}` or `{{ ref() }}` call, pulling upstream inputs cleanly at the top.
3. **Logical / transformation CTEs**: Focused steps that filter, deduplicate, join, aggregate, or calculate business fields.
4. **Final `SELECT`**: Explicit list of output columns with clean names and consistent types.

```sql
-- models/marts/sales/fct_orders.sql
-- Grain: one row per completed order_id

{{ config(
    materialized='table',
    file_format='delta',
    liquid_clustered_by=['order_date']
) }}

-- 1. Import CTEs (always pull inputs at the top)
WITH orders AS (
    SELECT
        order_id,
        customer_id,
        order_status,
        order_date,
        updated_at
    FROM {{ ref('stg_app__orders') }}
),

payments AS (
    SELECT
        order_id,
        payment_method,
        amount_usd
    FROM {{ ref('stg_stripe__payments') }}
    WHERE payment_status = 'succeeded'
),

-- 2. Logical CTEs (isolate joins and aggregations)
order_payments AS (
    SELECT
        order_id,
        SUM(amount_usd) AS gross_amount_usd,
        COUNT(*) AS payment_count
    FROM payments
    GROUP BY order_id
),

deduped_orders AS (
    SELECT
        order_id,
        customer_id,
        order_status,
        order_date,
        updated_at
    FROM orders
    QUALIFY ROW_NUMBER() OVER (
        PARTITION BY order_id
        ORDER BY updated_at DESC
    ) = 1
),

-- 3. Final output SELECT (explicit columns, no trailing semicolon)
final AS (
    SELECT
        o.order_id,
        o.customer_id,
        o.order_date,
        o.order_status,
        COALESCE(p.gross_amount_usd, 0.0) AS gross_amount_usd,
        COALESCE(p.payment_count, 0) AS payment_count,
        o.updated_at
    FROM deduped_orders AS o
    LEFT JOIN order_payments AS p
        ON o.order_id = p.order_id
)

SELECT
    order_id,
    customer_id,
    order_date,
    order_status,
    gross_amount_usd,
    payment_count,
    updated_at
FROM final
```

### Why CTEs Beat Nested Subqueries

Using named CTEs instead of deeply nested `FROM (SELECT ... FROM (SELECT ...))` subqueries improves readability without hurting performance:

- **Top-to-bottom readability**: Reviewers follow dependencies linearly instead of digging inside out from the deepest parenthesis.
- **Instant dependency scan**: Grouping all `ref()` and `source()` calls inside import CTEs makes a model's upstream inputs obvious in two seconds.
- **Easy debugging**: You can highlight any intermediate CTE or use the dbt VS Code extension to preview its rows directly.
- **No Photon penalty**: Databricks Catalyst/Photon optimizes logical CTE pipelines into a single execution plan, just like subqueries.

## Rules Every Model SQL File Must Follow

### 1. No DDL or DML Statements

Never write `CREATE TABLE`, `DROP TABLE`, `ALTER TABLE`, `INSERT INTO`, `UPDATE`, `DELETE`, `MERGE INTO`, or `USE SCHEMA` inside a model file. dbt handles all of those statements through its materialization macros.

### 2. No Trailing Semicolon (`;`)

Because dbt wraps your model's `SELECT` inside a larger statement (`CREATE OR REPLACE TABLE ... AS (<your SQL>)` or a contract validation subquery `SELECT * FROM (<your SQL>)`), a trailing semicolon can break SQL parsing on Databricks.

```sql
-- BAD: trailing semicolon can cause a parse error inside wrapper SQL
SELECT
    order_id,
    customer_id
FROM {{ ref('stg_orders') }};

-- GOOD: omit the trailing semicolon
SELECT
    order_id,
    customer_id
FROM {{ ref('stg_orders') }}
```

> [!Important]
> **Trailing semicolons break enforced contracts on Databricks**: When `contract: { enforced: true }` is enabled, dbt wraps your query in a subquery to validate column types. A trailing `;` inside that wrapper creates invalid SQL (`SELECT * FROM (SELECT ...;)`), failing the build on Databricks.

### 3. Avoid `SELECT *` Beyond Light Pass-Throughs

Listing columns explicitly in intermediate and mart models protects downstream consumers:

- **Schema safety**: New columns added upstream will not silently appear in BI dashboards or break Delta schemas.
- **Cleaner column-level lineage**: Static analysis and dbt Catalog trace exact field origins effortlessly.
- **Better Photon performance**: Reading only required columns lets Delta Lake skip irrelevant Parquet column chunks.

### 4. Never Hardcode Catalog or Schema Names

Always use `{{ source('source_name', 'table_name') }}` for raw bronze tables and `{{ ref('model_name') }}` for dbt models. Hardcoding `prod.bronze.orders` breaks the DAG and risks reading production data from development branches.

### 5. Declare One Clear Grain

Before writing joins, write a one-line comment stating what one row represents (for example, `-- Grain: one row per order_id`). Most silent revenue double-counting bugs come from joining a 1:1 table to a 1:many table without aggregating first.

## Databricks SQL Idioms Inside dbt Models

Because dbt passes your compiled query straight to Databricks SQL (Photon), you can use native Databricks SQL functions directly inside models:

- **`QUALIFY` with window functions**: Deduplicate Change Data Capture (CDC) rows cleanly in one step without wrapping the query in another subquery.
- **`TRY_CAST(col AS type)`**: Safely returns `NULL` instead of throwing an error on malformed source strings when `ANSI_MODE: TRUE` is enabled on your SQL Warehouse.
- **`COALESCE`, `IFF`, and `NULLIF`**: Express defensive null handling and zero-division protection concisely.
- **`DATE_TRUNC`, `DATEDIFF`, and `TIMESTAMPDIFF`**: Standardize event timestamps into daily, weekly, or monthly reporting grains.
- **Semi-structured columns (`PARSE_JSON`, `EXPLODE`, structs)**: Work naturally in Databricks SQL; note that if you create or read deeply nested `STRUCT` columns under **dbt v2**, you may occasionally need `+static_analysis: off` on that specific model if static type inference cannot resolve the nested type.

```sql
-- Example staging model using Databricks SQL idioms
WITH source_data AS (
    SELECT
        id,
        customer_id,
        status,
        amount_cents,
        created_ts,
        _rescued_data
    FROM {{ source('raw_stripe', 'charges') }}
),

cleaned AS (
    SELECT
        CAST(id AS STRING) AS charge_id,
        CAST(customer_id AS STRING) AS customer_id,
        LOWER(TRIM(status)) AS charge_status,
        TRY_CAST(amount_cents AS DECIMAL(18, 2)) / 100.0 AS amount_usd,
        CAST(created_ts AS TIMESTAMP) AS created_at
    FROM source_data
    WHERE id IS NOT NULL
    QUALIFY ROW_NUMBER() OVER (
        PARTITION BY id
        ORDER BY created_ts DESC
    ) = 1
)

SELECT
    charge_id,
    customer_id,
    charge_status,
    amount_usd,
    created_at
FROM cleaned
```

## SQL Models vs Ephemeral vs Python Models

Not every model creates a physical table or shares the same execution language:

| Model Type | File Extension | Object Created in Databricks | When to Use |
| :--- | :--- | :--- | :--- |
| **Materialized SQL model** | `.sql` | View, Table, Incremental, Materialized View, or Streaming Table | Default for almost all staging, intermediate, and mart logic |
| **Ephemeral SQL model** | `.sql` | None (inlined as a CTE in downstream SQL) | Small, single-step reusable helpers you do not need to query directly |
| **Python model** | `.py` | Delta table (`table` or `incremental`) | ML scoring, complex stats/NLP libraries, or transforms awkward in SQL |

```python
# Minimal Databricks Python model (models/marts/ml_customer_scores.py)
def model(dbt, session):
    dbt.config(materialized="table")
    df = dbt.ref("fct_orders")
    return df.groupBy("customer_id").count()
```

Python models are supported on Databricks in both dbt v1 and dbt v2 (materialized as `table` or `incremental`), though SQL models remain faster, simpler, and much cheaper on Photon SQL Warehouses.

## Previewing, Linting, and Formatting Models

### Inspect Compiled SQL and Live Rows

```bash
# Render Jinja and inspect pure SQL inside target/compiled/
dbt compile --select fct_orders

# Preview 10 output rows in your terminal without materializing a table
dbt show --select fct_orders --limit 10

# Run an ad-hoc inline query that still supports ref() and source()
dbt show --inline "SELECT COUNT(*) AS n FROM {{ ref('fct_orders') }}"
```

### Built-in Linting and Formatting in dbt v2

dbt v2 ships a fast Rust SQL linter and formatter directly inside the CLI and VS Code extension, reading existing `.sqlfluff` configuration files (up to 100x faster than Python SQLFluff):

```bash
# Check SQL style and rule violations across models
dbt lint

# Automatically format layout rules (LT*) on save or via CLI (alias: dbt fmt)
dbt format
```

Consistent formatting (comma placement, keyword casing, indentation) keeps pull request reviews focused on business logic rather than style nitpicks.

## Common Beginner Mistakes

| Mistake | Why It Breaks or Hurts | Better Approach |
| :--- | :--- | :--- |
| Writing `CREATE TABLE ... AS SELECT` inside `.sql` | Conflicts with dbt's own DDL wrapper | Write pure `SELECT` / `WITH` and set `materialized` config |
| Leaving a trailing `;` | Can cause syntax errors inside wrapper/contract subqueries | Remove semicolons at the end of model files |
| Hardcoding `prod.bronze.orders` | Breaks DAG lineage and dev/prod isolation | Use `{{ source() }}` and `{{ ref() }}` |
| Joining before deduplicating or aggregating | Silently multiplies rows and inflates KPIs | Deduplicate with `QUALIFY ROW_NUMBER()` and verify grain |
| Using `SELECT *` in Gold marts | Leaks unwanted upstream columns and breaks contracts | Explicitly name and cast output columns |
| Duplicate model filenames in two folders | Causes ambiguous `ref()` collisions at parse time | Prefix by layer and source (`stg_stripe__orders`, `stg_app__orders`) |

## Key Takeaways

- **A dbt SQL model is pure query logic**: Write one `SELECT` statement (with optional `WITH` CTEs and config block), no DDL/DML, and no trailing semicolon.
- **Follow the import -> logic -> final CTE structure**: Pull every `source()` and `ref()` into top-level CTEs, isolate joins/business rules in logical CTEs, and finish with an explicit column list.
- **State and protect your grain**: Deduplicate early with Databricks `QUALIFY ROW_NUMBER()`, aggregate before 1:many joins, and avoid `SELECT *` in marts.
- **Use SQL by default, Python when warranted**: Photon SQL Warehouses run SQL models cheaply and fast; reserve `.py` models for tasks SQL genuinely cannot express cleanly.
- **Verify early**: Use `dbt compile`, `dbt show`, and dbt v2's `dbt lint` / `dbt format` to validate logic and style before running full builds.

> [!Tip]
> **Write the grain on line 1**: Adding a short comment such as `-- Grain: one row per order_id` at the top of every model makes PR reviews faster and immediately pairs with the exact `unique` + `not_null` primary-key test you should add in YAML.
