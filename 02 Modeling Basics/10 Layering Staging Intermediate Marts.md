# Layering: Staging, Intermediate, and Marts

Organizing models into **staging**, **intermediate**, and **marts** turns a collection of ad-hoc SQL queries into a maintainable data warehouse. Instead of jumping directly from messy raw tables to executive dashboards inside a single 400-line file, each layer performs one clear job and feeds cleanly into the next.

## How dbt Layers Map to Databricks Medallion Architecture

Databricks teams describe data maturity using **Bronze**, **Silver**, and **Gold**. Standard dbt layering lines up directly with that pattern:

| Databricks Medallion | dbt Layer / Resource | Naming Pattern | Primary Responsibility |
| :--- | :--- | :--- | :--- |
| **Bronze** | Sources (`_sources.yml`) | Raw vendor names | Immutable landed data from ingestion tools (not built by dbt) |
| **Silver (Entry)** | **Staging** | `stg_<source>__<entity>` | 1:1 cleaning, renaming, casting, and light deduplication |
| **Silver (Core)** | **Intermediate** | `int_<entity>_<verb>` | Cross-source joins, reshaping, pre-aggregations, complex logic |
| **Gold** | **Marts** | `fct_<event>`, `dim_<entity>` | Business-domain tables shaped for BI, ML, and AI agents |

Think of a restaurant kitchen: **sources** are raw groceries off the delivery truck, **staging** washes and chops each ingredient individually, **intermediate** prepares sauces and sub-components, and **marts** plate the final dishes served to guests.

```text
models/
  staging/                     # Organized by SOURCE SYSTEM
    stripe/
      _sources.yml
      _stripe__models.yml
      stg_stripe__payments.sql
    app_db/
      _sources.yml
      _app_db__models.yml
      stg_app_db__orders.sql
  intermediate/                # Organized by BUSINESS DOMAIN
    finance/
      int_order_payments__pivoted.sql
  marts/                       # Organized by BUSINESS DOMAIN
    finance/
      _finance__models.yml
      fct_orders.sql
      dim_customers.sql
```

## Layer 1: Staging (`stg_<source>__<entity>`)

Staging models are the *atomic building blocks* of your project. Every raw table declared in `_sources.yml` gets **exactly one** staging model that translates quirky vendor naming and data types into your team's consistent conventions.

- **Naming rule**: `stg_<source>__<plural_entity>` (double underscore separates the source system from the table, avoiding collisions between `stg_stripe__orders` and `stg_shopify__orders`).
- **Folder organization**: Group by **source system** (`models/staging/stripe/`, `models/staging/salesforce/`).
- **Allowed transformations**: Renaming columns, casting data types (`CAST` / `TRY_CAST`), standardizing timestamps to UTC, converting units (cents to USD), basic string trimming/casing, and lightweight deduplication (`QUALIFY ROW_NUMBER()`).
- **Forbidden transformations**: Joins across different source tables, `GROUP BY` aggregations, and business-specific KPI formulas.
- **Typical materialization**: `view` (zero storage duplication, always fresh; switch to `table` or `incremental` only if a raw source requires expensive deduplication repeatedly downstream).

```sql
-- models/staging/stripe/stg_stripe__payments.sql
-- Grain: one row per payment_id

WITH source AS (
    SELECT
        id,
        order_id,
        payment_method,
        status,
        amount,
        created_at
    FROM {{ source('raw_stripe', 'payments') }}
),

renamed AS (
    SELECT
        CAST(id AS STRING) AS payment_id,
        CAST(order_id AS STRING) AS order_id,
        LOWER(TRIM(payment_method)) AS payment_method,
        LOWER(TRIM(status)) AS payment_status,
        TRY_CAST(amount AS DECIMAL(18, 2)) / 100.0 AS amount_usd,
        CAST(created_at AS TIMESTAMP) AS created_at
    FROM source
    WHERE id IS NOT NULL
    QUALIFY ROW_NUMBER() OVER (
        PARTITION BY id
        ORDER BY created_at DESC
    ) = 1
)

SELECT
    payment_id,
    order_id,
    payment_method,
    payment_status,
    amount_usd,
    created_at
FROM renamed
```

> [!Important]
> **Keep `source()` confined to staging**: Never call `{{ source() }}` inside an intermediate or mart model. Routing every raw table through one staging model guarantees that upstream vendor renames only ever require editing a single file.

## Layer 2: Intermediate (`int_<entity>_<verb>`)

Intermediate models handle the messy middle steps between clean atomic sources and polished business tables. They stop final mart SQL from swelling into unreadable walls of nested CTEs and eliminate duplicate join logic across multiple marts.

- **Naming rule**: `int_<entity>_<action_or_verb>` (for example, `int_order_payments__pivoted`, `int_customers__deduped`).
- **Folder organization**: Shift from source-based folders to **business-domain** folders (`models/intermediate/finance/`, `models/intermediate/marketing/`).
- **Allowed transformations**: Multi-model joins, pivoting/unpivoting, window functions, complex `CASE` classifications, and pre-aggregating 1:many child tables before joining to a parent entity.
- **Typical materialization**: `ephemeral` for tiny single-use helpers, `view` for inspectable logic, or `table` / `incremental` on Databricks when an intermediate result is computationally expensive or referenced by several downstream marts.
- **Exposure**: Internal only. Do not grant BI dashboards direct read access to intermediate schemas in Unity Catalog.

```sql
-- models/intermediate/finance/int_order_payments__pivoted.sql
-- Grain: one row per order_id

WITH payments AS (
    SELECT
        order_id,
        payment_method,
        payment_status,
        amount_usd
    FROM {{ ref('stg_stripe__payments') }}
    WHERE payment_status = 'succeeded'
),

pivoted AS (
    SELECT
        order_id,
        SUM(CASE WHEN payment_method = 'credit_card' THEN amount_usd ELSE 0 END) AS credit_card_amount_usd,
        SUM(CASE WHEN payment_method = 'gift_card' THEN amount_usd ELSE 0 END) AS gift_card_amount_usd,
        SUM(amount_usd) AS total_paid_amount_usd,
        COUNT(*) AS payment_count
    FROM payments
    GROUP BY order_id
)

SELECT
    order_id,
    credit_card_amount_usd,
    gift_card_amount_usd,
    total_paid_amount_usd,
    payment_count
FROM pivoted
```

## Layer 3: Marts (`fct_*` and `dim_*`)

Marts are the *business-facing contract* of your warehouse. Analysts, executives, Databricks AI/BI Dashboards, Semantic Layer metrics, and ML pipelines query these Gold tables directly.

- **Folder organization**: Grouped by business domain or department (`marts/finance/`, `marts/sales/`, `marts/product/`).
- **Dimensional modeling (Kimball star schema)**:
  - **Fact tables (`fct_*`)**: Capture events, transactions, or periodic measurements (for example, `fct_orders`, `fct_sessions`). Typically tall, contain numeric metrics and foreign keys to dimensions, and grow continuously.
  - **Dimension tables (`dim_*`)**: Describe business entities and attributes used to filter or group facts (for example, `dim_customers`, `dim_products`). Typically wider and change slowly over time.
- **One Big Table (OBT) option**: On Photon-accelerated Databricks SQL Warehouses, joining key dimension attributes into a wide denormalized mart (or companion OBT) can simplify self-serve BI and eliminate runtime joins when governed thoughtfully.
- **Typical materialization**: `table`, `incremental`, or `materialized_view`, tuned with `liquid_clustered_by` for fast pruning.
- **Governance and stability**: Document every column, sync descriptions to Unity Catalog with `persist_docs`, enforce primary/foreign key tests, and consider `contract: { enforced: true }` on critical tables so breaking column changes are caught at build time.

```sql
-- models/marts/finance/fct_orders.sql
-- Grain: one row per order_id

{{ config(
    materialized='table',
    file_format='delta',
    liquid_clustered_by=['order_date']
) }}

WITH orders AS (
    SELECT
        order_id,
        customer_id,
        order_status,
        order_date
    FROM {{ ref('stg_app_db__orders') }}
),

payments AS (
    SELECT
        order_id,
        credit_card_amount_usd,
        gift_card_amount_usd,
        total_paid_amount_usd,
        payment_count
    FROM {{ ref('int_order_payments__pivoted') }}
),

final AS (
    SELECT
        o.order_id,
        o.customer_id,
        o.order_date,
        o.order_status,
        COALESCE(p.credit_card_amount_usd, 0.0) AS credit_card_amount_usd,
        COALESCE(p.gift_card_amount_usd, 0.0) AS gift_card_amount_usd,
        COALESCE(p.total_paid_amount_usd, 0.0) AS total_paid_amount_usd,
        COALESCE(p.payment_count, 0) AS payment_count
    FROM orders AS o
    LEFT JOIN payments AS p
        ON o.order_id = p.order_id
)

SELECT
    order_id,
    customer_id,
    order_date,
    order_status,
    credit_card_amount_usd,
    gift_card_amount_usd,
    total_paid_amount_usd,
    payment_count
FROM final
```

## Strict Dependency Flow and Layer Rules

Healthy DAGs flow strictly left to right without skipping backward or looping across peer layers:

```text
GOOD:   source() --> staging --> intermediate --> marts --> BI / Semantic Layer
GOOD:   source() --> staging ------------------> marts   (when no complex prep is needed)

AVOID:  source() ------------------------------> marts   (bypasses cleaning layer)
AVOID:  staging  --> staging                             (causes tangled staging graphs)
AVOID:  mart A   --> mart B --> mart C                   (long fragile mart chains)
```

### Complete Layer Comparison Matrix

| Attribute | Staging | Intermediate | Marts |
| :--- | :--- | :--- | :--- |
| **Organized by** | Source system | Business domain | Business domain |
| **Reads from** | `source()` only (or seeds) | `ref()` to staging / intermediate | `ref()` to staging / intermediate |
| **Joins allowed?** | No (1:1 with source) | Yes | Yes (keeping logic clean) |
| **Aggregations allowed?** | No | Yes (pre-aggregate before joins) | Yes (to reach target grain) |
| **Default materialization** | `view` | `ephemeral` / `view` / `table` | `table` / `incremental` / `materialized_view` |
| **Unity Catalog schema** | `silver` (internal) | `silver` (internal) | `gold` (BI-facing) |
| **BI read access?** | No | No | Yes |

## Setting Layer Defaults in `dbt_project.yml`

Declare materializations, Unity Catalog schemas, and tags once per layer instead of repeating `{{ config() }}` in every SQL file:

```yaml
models:
  my_databricks_project:
    +file_format: delta
    +persist_docs:
      relation: true
      columns: true

    staging:
      +schema: silver
      +materialized: view
      +tags: ["staging"]

    intermediate:
      +schema: silver
      +materialized: ephemeral
      +tags: ["intermediate"]

    marts:
      +schema: gold
      +materialized: table
      +tags: ["marts"]
```

## When NOT to Over-Engineer Layers

Layering serves clarity, not dogma:

- **Skip empty pass-through models**: Do not create an `int_` model that simply does `SELECT col1, col2 FROM {{ ref('stg_orders') }}` with zero filtering, joining, or reshaping. A mart can `ref()` a staging model directly when transformation logic is simple.
- **Promote heavy ephemeral models**: If three marts reference the same expensive `ephemeral` intermediate model, Databricks recomputes that CTE three separate times. Switch that `int_` model to `table` or `incremental` so it computes once and gets reused.
- **Break mart-to-mart chains**: When `fct_b` needs logic from `fct_a`, pull the shared logic upward into an `int_` model that both marts reference independently.

## Common Layering Mistakes

| Mistake | Why It Hurts | Better Approach |
| :--- | :--- | :--- |
| Putting business aggregations inside `stg_*` | Destroys reusable atomic grain for other teams | Keep staging 1:1 with source; aggregate in `int_` or marts |
| Calling `source()` straight inside marts | Couples dashboards tightly to raw vendor schemas | Always read raw tables via one staging model |
| Making every `int_` model ephemeral blindly | Causes huge compiled SQL strings and repeated Photon scans | Materialize shared or expensive `int_` models as `table` |
| Letting BI tools query staging/intermediate | Exposes unstable internal columns and breaks governance | Grant BI roles `SELECT` exclusively on `gold` mart schemas |
| Unbounded `mart -> mart -> mart` chains | Slow debugging and brittle schema cascades | Move shared logic upstream into `intermediate/` |

## Key Takeaways

- **Three layers mirror Medallion**: **Sources** (Bronze), **staging** and **intermediate** (Silver), and **marts** (Gold) give every SQL transformation a clear, predictable home.
- **Staging cleans 1:1 per source**: Organize by source system, restrict `source()` calls to this layer, rename/cast/deduplicate, and materialize as `view`.
- **Intermediate handles reusable complexity**: Organize by business domain, join and pre-aggregate staging inputs, and choose `ephemeral`, `view`, or `table` based on reuse and compute cost.
- **Marts serve the business**: Build `fct_*` and `dim_*` (or deliberate OBTs) materialized as `table`, `incremental`, or `materialized_view` with explicit schemas, liquid clustering, docs, and tests.
- **Flow strictly downstream**: Never pull raw `source()` into marts, skip unnecessary pass-through `int_` files, and restrict Unity Catalog BI grants to Gold schemas.

> [!Tip]
> **Watch compiled SQL size on ephemeral chains**: If an intermediate model is referenced by two or more heavy downstream marts (or compiles into a giant nested CTE block), switch it from `ephemeral` to `table` so Databricks executes it once and speeds up both debugging and Photon runtimes.
