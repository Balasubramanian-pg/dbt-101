# Model Contracts and Constraints

A **model contract** guarantees the exact *shape* of a model's output (every column name, data type, and optional constraint) before dbt writes or replaces the table in Databricks. While **data tests** inspect rows *after* a model builds, an enforced contract acts as a strict build-time schema agreement so downstream BI dashboards, ML pipelines, and other dbt projects never break from silent column renames or type drift.

## Contracts vs Data Tests

| Dimension | Model Contract (`contract: enforced: true`) | Data Tests (`data_tests:`) |
| :--- | :--- | :--- |
| **What it guarantees** | **Schema shape** (exact column names, types, DDL constraints) | **Data values** (no duplicates, valid enums, reconciliations) |
| **When it runs** | **Build-time** (blocks write if query shape violates YAML) | **Post-build** (queries the materialized table) |
| **Detects extra/missing columns?** | Yes (fails immediately) | No (unless custom package test added) |
| **Detects type changes (e.g., `bigint` -> `double`)?** | Yes | No |
| **Works on `ephemeral`?** | No (`table`, `incremental`, `view` only) | Yes |
| **Requires listing every column?** | Yes | No (test only selected columns) |

> [!Important]
> **Contracts complement tests rather than replacing them**: A contract guarantees `order_id` exists as a `STRING`, yet it does not verify that `order_id` is unique or that revenue reconciles with Stripe. Keep `data_tests:` alongside enforced contracts on critical Gold marts.

## Enabling a Model Contract in YAML

Set `contract: { enforced: true }` inside the model's `config:` block and declare **every single output column** with both **`name`** and **`data_type`** using Databricks SQL types:

```yaml
# models/marts/finance/_finance__models.yml
version: 2

models:
  - name: fct_orders
    description: "Published orders fact table (strict public contract)."
    config:
      materialized: table
      contract:
        enforced: true
        # Optional: set false to disable type-alias normalization (default: true)
        alias_types: true

    # Table-level constraints (composite keys, foreign keys, check expressions)
    constraints:
      - type: primary_key
        columns: [order_id]
        name: pk_fct_orders
      - type: foreign_key
        columns: [customer_id]
        to: ref('dim_customers')
        to_columns: [customer_id]
        name: fk_fct_orders_customer
      - type: check
        expression: "order_amount_usd >= 0"
        name: chk_non_negative_order_amount

    columns:
      - name: order_id
        data_type: string
        description: "Primary order identifier."
        constraints:
          - type: not_null
        data_tests:
          - unique
          - not_null

      - name: customer_id
        data_type: string
        constraints:
          - type: not_null
        data_tests:
          - not_null
          - relationships:
              arguments:
                to: ref('dim_customers')
                field: customer_id

      - name: order_date
        data_type: date
        constraints:
          - type: not_null

      - name: order_amount_usd
        data_type: decimal(18,2)
```

### What Happens When a Model Violates Its Contract

dbt validates three things **before** overwriting the target Databricks relation:

1. **Exact column set**: Missing a YAML column or selecting an unlisted extra column fails immediately.
2. **Matching data types**: Returning `DOUBLE` when the contract declares `DECIMAL(18,2)` (or `INT` when strict `alias_types: false` expects `BIGINT`) fails immediately.
3. **DDL constraints**: dbt includes supported constraints inside the generated Databricks `CREATE TABLE` / `ALTER TABLE` statements.

## Constraints on Databricks Unity Catalog (Enforced vs Informational)

This is the single biggest Databricks-specific nuance with dbt contracts: **Unity Catalog does NOT physically enforce `primary_key` or `foreign_key` constraints.**

| Constraint Type | Databricks Unity Catalog Behavior | Blocks Bad Writes? | Still Need a dbt `data_test`? |
| :--- | :--- | :--- | :--- |
| **`not_null`** | **Enforced** (`NOT NULL` DDL constraint on Delta tables) | **Yes** | Optional (good for clear CI diagnostics) |
| **`check`** | **Enforced** (Delta `CHECK` constraint expression) | **Yes** | Optional (useful on views where DDL does not apply) |
| **`primary_key`** | **Informational only** (metadata + Photon optimizer hint) | **No** (allows duplicates) | **Yes** (`unique` + `not_null` required) |
| **`foreign_key`** | **Informational only** (metadata + ERD lineage hint) | **No** (allows orphans) | **Yes** (`relationships` required) |
| **`unique`** | Not enforced natively as Delta DDL constraint | **No** | **Yes** (`unique` required) |

> [!Important]
> **Never rely on `primary_key` or `foreign_key` constraints to stop bad data in Databricks**: Delta Lake and Unity Catalog treat them as informational metadata only. Always pair them with `unique` and `relationships` `data_tests:` to guarantee uniqueness and referential integrity.

*Why still declare informational `primary_key` / `foreign_key` constraints?* Unity Catalog displays entity-relationship diagrams inside Catalog Explorer, external BI/AI tools read relationship metadata for automatic joins, and Databricks SQL optimizers can leverage constraint metadata during query planning.

## Matching Model SQL to the Contract

Because `contract: enforced: true` compares your SQL output schema directly against YAML, cast computed columns explicitly in the final `SELECT` and **never leave a trailing semicolon**:

```sql
-- models/marts/finance/fct_orders.sql
SELECT
    CAST(order_id AS STRING) AS order_id,
    CAST(customer_id AS STRING) AS customer_id,
    CAST(order_date AS DATE) AS order_date,
    CAST(order_amount_usd AS DECIMAL(18, 2)) AS order_amount_usd
FROM {{ ref('int_orders_enriched') }}
```

### Trailing Semicolon Gotcha on Databricks

When validating an enforced contract, dbt wraps your query in a subquery (`SELECT * FROM (<your model SQL>)`) to check column types. A trailing `;` at the end of your `.sql` file creates invalid SQL inside that wrapper (`SELECT * FROM (SELECT ...;)`), failing the build on Databricks.

## Supported Materializations and Incremental Behavior

| Materialization | Contract Supported? | Notes |
| :--- | :--- | :--- |
| **`table`** | Yes | Full schema + DDL constraint enforcement |
| **`incremental`** | Yes | Combine with `on_schema_change: append_new_columns` or `fail` to align schema evolution |
| **`view`** | Partial (names & types only) | Validates schema; Databricks views cannot hold physical `NOT NULL` / `CHECK` DDL constraints |
| **`ephemeral`** | **No** | Fails parse if enforced |

### Common Databricks `data_type` Values

- Strings: `string`
- Integers: `int`, `bigint` (avoid ambiguous `integer` if `alias_types: false`)
- Exact numbers: `decimal(18,2)` (preferred for money over `float` / `double`)
- Booleans: `boolean`
- Temporal: `date`, `timestamp`, `timestamp_ntz`
- Complex: `array<string>`, `map<string,string>`, `struct<a:string,b:int>`

*(If a `versioned` model has an enforced contract and a downstream team depends on it, removing a column or changing its `data_type` should trigger a new **model version** such as `v2` rather than breaking `v1` in place.)*

## Where to Enforce Contracts (and Where Not To)

- **Enforce contracts on**: Gold **marts** (`fct_*`, `dim_*`), `public` models shared across projects (dbt Mesh), reverse-ETL feeds, and ML feature tables where a surprise rename breaks downstream consumers.
- **Skip contracts on**: Rapidly evolving **staging** views (upstream vendor APIs add columns constantly) and experimental **intermediate** models where enforcing every column slows iteration without protecting an external consumer.

## Common Contract Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Leaving out one column from YAML | Build fails: column count mismatch | Declare every output column with `name` + `data_type` |
| Leaving a trailing `;` in model SQL | Syntax error inside contract wrapper subquery | Remove trailing semicolons from model files |
| Expecting `primary_key` to block duplicate Delta rows | Duplicates still land in Gold table | Add `unique` + `not_null` under `data_tests:` |
| Using `float` / `double` mismatching `decimal(18,2)` | Contract type mismatch error | Explicitly `CAST(... AS DECIMAL(18, 2))` in final `SELECT` |
| Enforcing contracts on `ephemeral` models | Parse error | Materialize as `table`, `incremental`, or `view`, or disable contract |

## Key Takeaways

- **Contracts enforce schema at build time**: Setting `contract: { enforced: true }` requires declaring every column's exact `name` and Databricks `data_type` in YAML and blocks breaking changes before the target table is updated.
- **Know what Databricks enforces vs documents**: Unity Catalog enforces **`not_null`** and Delta **`check`** constraints, while **`primary_key`** and **`foreign_key`** are **informational only** (always back them with `unique` and `relationships` `data_tests:`).
- **Cast explicitly and skip trailing semicolons**: Explicit `CAST()` calls prevent subtle type mismatches, and omitting `;` avoids breaking dbt's wrapper validation query.
- **Apply contracts selectively**: Enforce them on published Gold marts, cross-project models, and critical downstream feeds rather than fast-changing staging views.
- **Pair with model versioning for breaking changes**: When a contracted schema must change incompatibly, introduce a new version instead of silently breaking existing consumers.

> [!Tip]
> **Let `dbt` generate contract columns faster**: Run `dbt run --select fct_orders` once in dev, then query `DESCRIBE TABLE dev.analytics_alice_gold.fct_orders` in Databricks SQL (or use the dbt VS Code extension) to copy exact column names and Databricks SQL data types straight into your YAML contract.
