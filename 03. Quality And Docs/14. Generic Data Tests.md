# Generic Data Tests

**Generic data tests** (historically called *schema tests*) are reusable, parameterized checks that you attach to models, columns, sources, seeds, or snapshots in YAML. Every generic test compiles into a `SELECT` query executed against Databricks: **zero returned rows means pass**, and **one or more returned rows means fail** (or warn).

## The Four Built-In Generic Tests

dbt ships four built-in generic tests out of the box. Together, they catch the most common silent warehouse bugs (duplicates, missing IDs, unexpected enums, and broken foreign keys).

| Test | What It Checks | Ignores `NULL` Values? | Typical Target |
| :--- | :--- | :--- | :--- |
| **`unique`** | No duplicate values exist in the column | Yes | Primary keys (`order_id`) |
| **`not_null`** | No `NULL` values exist in the column | No (fails on `NULL`) | Primary keys, required timestamps, core amounts |
| **`accepted_values`** | Every value belongs to an explicit allowlist | Yes | Status, category, and boolean-like columns |
| **`relationships`** | Every child key exists in a parent model/source column | Yes | Foreign keys (`customer_id` referencing `dim_customers`) |

> [!Important]
> **`unique`, `accepted_values`, and `relationships` ignore `NULL`s**: A primary key tested only with `unique` will pass even if half the table is `NULL`. Always pair `unique` with `not_null` on primary keys and add `not_null` wherever `NULL` is invalid.

## Declaring Generic Tests in Modern YAML (dbt 1.10.8+ and v2)

In modern dbt, three YAML conventions matter:
- Use **`data_tests:`** instead of the legacy `tests:` key.
- Nest test inputs (such as `values`, `to`, `field`) under **`arguments:`** (required in dbt v2; default since v1.10.8).
- Keep execution controls (such as `severity`, `where`, `store_failures`) separate under **`config:`**.

```yaml
# models/marts/finance/_finance__models.yml
version: 2

models:
  - name: fct_orders
    description: "One row per completed order."
    columns:
      - name: order_id
        description: "Primary key."
        data_tests:
          - unique
          - not_null

      - name: order_status
        data_tests:
          - not_null
          - accepted_values:
              arguments:
                values: ["pending", "completed", "cancelled", "refunded"]
              config:
                severity: warn

      - name: customer_id
        data_tests:
          - not_null
          - relationships:
              arguments:
                to: ref('dim_customers')
                field: customer_id
              config:
                where: "order_date >= DATE '2026-01-01'"
```

*(Note: For `accepted_values` on numeric columns or non-string values, pass `quote: false` inside `arguments:` so dbt does not wrap numbers in single quotes.)*

## What Each Built-In Test Compiles Into

Understanding the underlying SQL explains both pass/fail behavior and Databricks compute cost:

```sql
-- 1. unique
SELECT order_id AS unique_field, COUNT(*) AS n_records
FROM prod.gold.fct_orders
WHERE order_id IS NOT NULL
GROUP BY order_id
HAVING COUNT(*) > 1

-- 2. not_null
SELECT order_id
FROM prod.gold.fct_orders
WHERE order_id IS NULL

-- 3. accepted_values
WITH all_values AS (
    SELECT order_status AS value_field, COUNT(*) AS n_records
    FROM prod.gold.fct_orders
    GROUP BY order_status
)
SELECT *
FROM all_values
WHERE value_field NOT IN ('pending', 'completed', 'cancelled', 'refunded')
  AND value_field IS NOT NULL

-- 4. relationships
WITH child AS (
    SELECT customer_id AS from_field
    FROM prod.gold.fct_orders
    WHERE customer_id IS NOT NULL
),
parent AS (
    SELECT customer_id AS to_field
    FROM prod.gold.dim_customers
)
SELECT from_field
FROM child
LEFT JOIN parent ON child.from_field = parent.to_field
WHERE parent.to_field IS NULL
```

Notice that `unique` and `accepted_values` scan and group the table, while `relationships` performs a `LEFT JOIN` against the parent table.

## Essential Test Configurations (`config:`)

Control *how*, *where*, and *when* tests fail by attaching settings under `config:` (or globally in `dbt_project.yml` under `data_tests:`):

| Config Key | Purpose | Example |
| :--- | :--- | :--- |
| `severity` | `error` (default, blocks downstream in `dbt build`) or `warn` | `severity: warn` |
| `error_if` / `warn_if` | Row-count thresholds before warning or failing | `warn_if: ">10"`, `error_if: ">500"` |
| `where` | Filter rows tested (saves Photon DBUs on huge Delta tables) | `where: "order_date >= CURRENT_DATE() - 7"` |
| `store_failures` | Write failing rows into a Databricks audit table | `store_failures: true` |
| `store_failures_as` | `table`, `view`, or `ephemeral` (default behavior) | `store_failures_as: table` |
| `limit` | Cap returned failing rows when inspecting failures | `limit: 100` |
| `fail_calc` | Expression used to count failures (default `count(*)`) | `fail_calc: "sum(n_records)"` |
| `name` | Shorter custom name replacing dbt's long auto-generated name | `name: fct_orders_valid_status` |

## Cutting Test Costs with Batch Tests (dbt v2)

On large Databricks tables, ten separate `not_null` and `unique` tests normally trigger ten independent SQL queries scanning the same Delta table. In **dbt v2**, **`--batch-tests`** folds compatible `unique` and `not_null` tests targeting the same model into one query per test type, while still reporting each test's individual pass/fail result.

In dbt Labs' internal testing, batch testing reduced test runtime by roughly 40%, query count by 65%, and warehouse cost by 15%.

### When Tests Qualify for Batching

dbt batches tests only when **all** of these hold:
- Tests are **`unique`** or **`not_null`**
- Attached to the **same model**
- At least **two** tests share the same type
- Using **default configuration** (setting `severity`, `error_if`, `warn_if`, `fail_calc`, `limit`, `where`, `store_failures`, or `store_failures_as` excludes that test from batching)

Enable batching via CLI, environment variable, or `dbt_project.yml`:

```bash
# CLI flag (works on dbt test and dbt build)
dbt build --batch-tests

# Environment variable
export DBT_ENGINE_BATCH_TESTS=true
dbt test
```

```yaml
# dbt_project.yml
flags:
  batch_tests: true
```

## Popular Package Tests (`dbt_utils` and `dbt_expectations`)

Before writing custom test logic, check open-source packages (installed via `packages.yml`):

- **`dbt_utils.unique_combination_of_columns`**: Tests composite primary keys (for example, `['order_id', 'line_item_id']`) at the model level rather than column level.
- **`dbt_utils.accepted_range`**: Checks numeric or date bounds (`min_value`, `max_value`, inclusive flags).
- **`dbt_utils.expression_is_true`**: Asserts row-level invariants such as `net_amount <= gross_amount`.
- **`dbt_utils.equal_rowcount`**: Compares row counts between a refactored mart and its upstream source or legacy table.
- **`dbt_expectations`**: Provides regex checks, distribution checks, column-count checks, and null-proportion thresholds.

```yaml
models:
  - name: fct_order_items
    data_tests:
      - dbt_utils.unique_combination_of_columns:
          arguments:
            combination_of_columns:
              - order_id
              - line_item_id
```

## Writing Your Own Custom Generic Test

Generic tests are Jinja `{% test %}` blocks stored in `tests/generic/` (or `macros/`). They accept standard arguments **`model`** (the relation being tested, even for sources/seeds/snapshots) and optional **`column_name`**:

```sql
-- tests/generic/test_is_non_negative.sql
{% test is_non_negative(model, column_name) %}

SELECT
    {{ column_name }} AS invalid_value
FROM {{ model }}
WHERE {{ column_name }} < 0

{% endtest %}
```

Reuse it on any numeric column across your entire project:

```yaml
columns:
  - name: order_amount_usd
    data_tests:
      - is_non_negative
```

## Running and Debugging Generic Tests

```bash
# Run all tests attached to one model
dbt test --select fct_orders

# Run tests and store failing rows in Databricks for fast SQL inspection
dbt test --select fct_orders --store-failures

# Build and test together (stops downstream models immediately on error)
dbt build --select +fct_orders
```

## Key Takeaways

- **Zero rows = pass**: All four built-in generic tests (`unique`, `not_null`, `accepted_values`, `relationships`) compile into `SELECT` queries looking for violating rows.
- **Guard against `NULL` blind spots**: `unique`, `accepted_values`, and `relationships` skip `NULL`s, so primary keys and required columns always need `not_null`.
- **Follow modern v1.10.8+ / v2 YAML syntax**: Use `data_tests:`, place test inputs under `arguments:`, and keep execution settings (`severity`, `where`, `store_failures`) under `config:`.
- **Optimize large Databricks tables**: Add `where:` filters to prune Delta partitions, enable `--batch-tests` in dbt v2 for default `unique`/`not_null` tests, and use `--store-failures` when debugging.
- **Reuse before rewriting**: Adopt `dbt_utils` for composite keys and ranges, or save reusable `{% test %}` blocks inside `tests/generic/`.

> [!Tip]
> **Start every model with primary-key tests**: At minimum, apply `unique` and `not_null` on every single-column primary key (or `dbt_utils.unique_combination_of_columns` + `not_null` on composite keys) to catch fan-out joins before they silently inflate downstream KPIs.
