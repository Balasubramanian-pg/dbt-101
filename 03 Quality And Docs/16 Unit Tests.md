# Unit Tests

**Unit tests** verify your model's *SQL transformation logic* using tiny, handcrafted mock inputs and expected outputs, before the model ever runs against real production data. While **data tests** check whether real Databricks data looks healthy *after* a build, **unit tests** check whether your `CASE` statements, window functions, joins, and edge-case calculations behave accurately *before* materializing a table.

## Unit Tests vs Data Tests

| Dimension | Data Tests (`data_tests:`) | Unit Tests (`unit_tests:`) |
| :--- | :--- | :--- |
| **What they test** | Actual **data quality** in Databricks tables | Your **SQL logic** on edge cases |
| **Inputs** | Live production/dev tables | Small static mock rows (`given:`) |
| **Execution order in `dbt build`** | **After** the model materializes | **Before** the model materializes (fails fast) |
| **Pass condition** | Query returns zero failing rows | Output matches `expect:` rows exactly |
| **Best use cases** | `unique`, `not_null`, FKs, freshness, reconciliation | Complex `CASE`, regex, `QUALIFY`, null math, incremental logic |
| **Supported model types** | Models, sources, seeds, snapshots | SQL models (not Python models) |

> [!Important]
> **Unit tests do not replace data tests**: Unit tests prove your SQL handles a `NULL` or leap-year row correctly, yet they cannot catch duplicate vendor records arriving in raw Bronze tomorrow. Use both together.

## Anatomy of a Unit Test (YAML)

Unit tests live inside YAML files under `models/` (alongside your model definitions) using the top-level **`unit_tests:`** key. Each test has four parts:

- **`name`**: Unique name describing the scenario being verified.
- **`model`**: The SQL model under test.
- **`given`**: Mock input rows for every upstream `ref()` or `source()` (and `this` for incremental tests).
- **`expect`**: The exact expected output rows (you only need to include the columns relevant to the assertion).

### Example 1: Testing Edge Cases with `dict` Format (Default)

Suppose `int_customer_tiers` classifies customers based on lifetime spend and handles `NULL`s:

```sql
-- models/intermediate/int_customer_tiers.sql
SELECT
    customer_id,
    COALESCE(lifetime_spend_usd, 0) AS clean_spend_usd,
    CASE
        WHEN lifetime_spend_usd >= 1000 THEN 'vip'
        WHEN lifetime_spend_usd >= 100 THEN 'standard'
        ELSE 'starter'
    END AS customer_tier
FROM {{ ref('int_customer_spend') }}
```

```yaml
# models/intermediate/_int__unit_tests.yml
version: 2

unit_tests:
  - name: test_customer_tier_boundaries_and_nulls
    description: "Verifies exact tier thresholds ($100, $1000) and NULL spend handling."
    model: int_customer_tiers
    given:
      - input: ref('int_customer_spend')
        rows:
          - { customer_id: "c1", lifetime_spend_usd: null }
          - { customer_id: "c2", lifetime_spend_usd: 99.99 }
          - { customer_id: "c3", lifetime_spend_usd: 100.00 }
          - { customer_id: "c4", lifetime_spend_usd: 1000.00 }
    expect:
      rows:
        - { customer_id: "c1", clean_spend_usd: 0, customer_tier: "starter" }
        - { customer_id: "c2", clean_spend_usd: 99.99, customer_tier: "starter" }
        - { customer_id: "c3", clean_spend_usd: 100.00, customer_tier: "standard" }
        - { customer_id: "c4", clean_spend_usd: 1000.00, customer_tier: "vip" }
```

Notice that you only need to list the columns your model actually reads in `given:` and the columns you want to assert in `expect:`. Unlisted columns are ignored during comparison, keeping tests concise and resistant to unrelated schema additions.

## The Three Mock Data Formats (`dict`, `csv`, `sql`)

dbt supports three ways to write mock rows in `given:` and `expect:`:

| Format | Best For | Where Rows Live |
| :--- | :--- | :--- |
| **`dict`** (default) | Small, readable tests with simple scalars | Inline YAML list of objects |
| **`csv`** | Wider tables or many rows | Inline CSV string or external `tests/fixtures/*.csv` |
| **`sql`** | Complex Databricks types (`ARRAY`, `MAP`, `STRUCT`, `DECIMAL`, timestamps) | Inline `SELECT` statements or `tests/fixtures/*.sql` |

### Example 2: External CSV Fixture (`tests/fixtures/`)

For larger mock tables, keep YAML clean by placing CSV fixtures inside `tests/fixtures/`:

```yaml
unit_tests:
  - name: test_order_deduplication
    model: stg_app__orders
    given:
      - input: source('raw_app', 'orders')
        format: csv
        fixture: sample_raw_orders   # Reads tests/fixtures/sample_raw_orders.csv
    expect:
      format: csv
      fixture: expected_stg_orders
```

### Example 3: Databricks Complex Types with `format: sql`

When testing Databricks arrays, structs, maps, or exact `DECIMAL`/`TIMESTAMP` casts, `format: sql` avoids YAML type-casting quirks:

```yaml
unit_tests:
  - name: test_explodes_order_tags
    model: int_order_tags
    given:
      - input: ref('stg_orders')
        format: sql
        rows: |
          SELECT 'o1' AS order_id, ARRAY('rush', 'gift') AS tags
          UNION ALL
          SELECT 'o2' AS order_id, ARRAY('standard') AS tags
    expect:
      format: sql
      rows: |
          SELECT 'o1' AS order_id, 'rush' AS tag
          UNION ALL
          SELECT 'o1' AS order_id, 'gift' AS tag
          UNION ALL
          SELECT 'o2' AS order_id, 'standard' AS tag
```

## Unit Testing Incremental Models and Macros (`overrides:`)

Incremental models branch on `is_incremental()` and query `{{ this }}`. Use **`overrides:`** to simulate both full-refresh and incremental runs, and mock `input: this` for the existing Delta table state:

```yaml
unit_tests:
  - name: test_incremental_filters_only_newer_rows
    model: fct_events
    overrides:
      macros:
        is_incremental: true
      vars:
        lookback_days: 0
    given:
      - input: this
        rows:
          - { event_id: "e1", updated_at: "2026-12-20 10:00:00" }
      - input: ref('stg_events')
        rows:
          - { event_id: "e1", updated_at: "2026-12-20 10:00:00" }   # Old (skip)
          - { event_id: "e2", updated_at: "2026-12-21 09:00:00" }   # New (keep)
    expect:
      rows:
        - { event_id: "e2", updated_at: "2026-12-21 09:00:00" }
```

You can also mock `dbt_utils` or custom project macros under `overrides: macros:`, plus `vars:` and `env_vars:`, making time-dependent or config-dependent SQL completely deterministic.

## Selecting and Running Unit Tests

```bash
# Run every unit test in the project
dbt test --select test_type:unit

# Run only data tests (skip unit tests)
dbt test --select test_type:data

# Run unit tests attached to one model
dbt test --select int_customer_tiers,test_type:unit

# Run unit tests automatically BEFORE materializing the model
dbt build --select int_customer_tiers
```

### How Unit Tests Execute on Databricks (and dbt v2 Note)

- **Default execution**: dbt compiles your mock `given:` rows into CTEs/literals and executes a comparison query on your Databricks SQL Warehouse (comparing actual output against `expect:`).
- **Schema dependency requirement**: Standard warehouse-backed unit tests require upstream tables to exist so dbt can read their column types (even with zero rows). In CI pipelines building into a fresh schema, run `dbt run --empty` first so empty schemas exist cheaply before running `dbt test --select test_type:unit`.
- **dbt v2 note**: dbt v2 is rolling out **local unit tests** (Alpha) to execute supported unit tests in-memory without round-tripping to Databricks.

> [!Tip]
> **Restrict unit tests to complex logic**: Writing unit tests for every simple staging rename creates high maintenance overhead. Focus unit tests on high-risk logic where bugs hurt most: `CASE` classifications, window deduplication (`QUALIFY ROW_NUMBER()`), date/timezone math, `COALESCE`/null arithmetic, and incremental watermarks.

## Common Unit Test Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Forgetting one upstream `ref()` or `source()` in `given:` | Parse/compilation error for missing mock input | Mock every input referenced by the model (even if empty: `rows: []`) |
| Mocking all 50 columns of a wide model | Brittle tests that break on unrelated column additions | Include only columns read or asserted by the test |
| Testing nondeterministic `CURRENT_TIMESTAMP()` without override | Flaky results across days/runs | Pass dates via `var()` or mock time macros under `overrides:` |
| Using `dict` format for Databricks `ARRAY`/`STRUCT`/`MAP` | Casting or parse failure on SQL Warehouse | Switch that input/expect block to `format: sql` |
| Missing empty upstream tables in a fresh CI schema | Table-not-found error during column type lookup | Run `dbt run --empty` (or `--defer --state`) first |

## Key Takeaways

- **Unit tests validate SQL logic, not live data**: Define mock `given:` inputs and `expect:` outputs in YAML so dbt catches logic bugs *before* materializing tables in `dbt build`.
- **Pick the right mock format**: Use `dict` (default) for small scalar tests, `csv` (inline or `tests/fixtures/`) for tabular fixtures, and `format: sql` for Databricks complex types (`ARRAY`, `STRUCT`, `MAP`, `DECIMAL`).
- **Test incremental paths safely**: Mock `input: this` alongside `overrides: { macros: { is_incremental: true } }` to verify watermark and deduplication behavior without touching production Delta tables.
- **Keep tests minimal and high-signal**: Include only columns relevant to the test, mock empty inputs with `rows: []`, and focus unit tests on complex business rules rather than trivial pass-through staging models.
- **Pair unit tests with data tests**: Unit tests protect your transformation code; generic and singular data tests protect against real-world data surprises in Databricks.

> [!Tip]
> **Add a unit test every time you fix a SQL bug**: Reproduce the exact failing input row in `given:` and the corrected output in `expect:` so the same edge case can never quietly regress in a future refactor.
