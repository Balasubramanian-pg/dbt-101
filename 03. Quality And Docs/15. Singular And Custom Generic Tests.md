# Singular and Custom Generic Tests

The four built-in generic tests (`unique`, `not_null`, `accepted_values`, `relationships`) cover basic relational hygiene, yet real business bugs hide inside domain rules: *net revenue exceeded gross revenue*, *Stripe payouts stopped matching orders*, *end date precedes start date*, or *malformed email strings slipped past staging*. dbt handles those checks with **singular tests** (one-off SQL queries) and **custom generic tests** (reusable parameterized Jinja test macros).

## Singular vs Custom Generic vs Unit Tests

| Test Type | Where It Lives | Reusability | Best Used For |
| :--- | :--- | :--- | :--- |
| **Singular data test** | `tests/*.sql` | One-off (single assertion) | Complex cross-table reconciliations and unique business invariants |
| **Custom generic test** | `tests/generic/*.sql` (or `macros/*.sql`) | Reusable across many models/columns | Repeated domain rules (`is_non_negative`, `valid_email_regex`, `date_order`) |
| **Unit test** | YAML under `unit_tests:` | Reusable logic fixtures | Verifying SQL logic (`CASE`, windows, edge cases) against tiny mock inputs |

Both singular and custom generic tests follow the exact same pass/fail contract as built-in tests: dbt executes the compiled `SELECT` query against Databricks, and **zero returned rows means pass**.

## Singular Data Tests (One-Off Assertions)

A **singular test** is a standalone `.sql` file inside `tests/` (configured via `test-paths` in `dbt_project.yml`). It contains a pure `SELECT` statement returning *only the violating rows*, with **no** `{% test %}` wrapper and **no** trailing semicolon.

### Example 1: Single-Model Business Invariant

```sql
-- tests/assert_fct_orders_net_lte_gross.sql
-- Fails if any order has negative net revenue or net revenue greater than gross

{{ config(
    severity='error',
    store_failures=true,
    tags=['finance', 'daily']
) }}

SELECT
    order_id,
    order_date,
    gross_amount_usd,
    net_amount_usd,
    (net_amount_usd - gross_amount_usd) AS variance_usd
FROM {{ ref('fct_orders') }}
WHERE net_amount_usd < 0
   OR net_amount_usd > gross_amount_usd
```

### Example 2: Cross-Table Financial Reconciliation

Reconciliation tests compare totals across two layers (for example, gold `fct_orders` vs silver `stg_stripe__payments`) using a small rounding tolerance so harmless floating-point differences do not trigger false alarms:

```sql
-- tests/assert_orders_reconcile_to_payments.sql
WITH order_totals AS (
    SELECT
        order_date,
        SUM(total_paid_amount_usd) AS orders_usd
    FROM {{ ref('fct_orders') }}
    WHERE order_date >= CURRENT_DATE() - 30
    GROUP BY order_date
),

payment_totals AS (
    SELECT
        CAST(created_at AS DATE) AS payment_date,
        SUM(amount_usd) AS payments_usd
    FROM {{ ref('stg_stripe__payments') }}
    WHERE payment_status = 'succeeded'
      AND CAST(created_at AS DATE) >= CURRENT_DATE() - 30
    GROUP BY CAST(created_at AS DATE)
)

SELECT
    COALESCE(o.order_date, p.payment_date) AS check_date,
    COALESCE(o.orders_usd, 0) AS orders_usd,
    COALESCE(p.payments_usd, 0) AS payments_usd,
    ABS(COALESCE(o.orders_usd, 0) - COALESCE(p.payments_usd, 0)) AS abs_diff_usd
FROM order_totals AS o
FULL OUTER JOIN payment_totals AS p
    ON o.order_date = p.payment_date
WHERE ABS(COALESCE(o.orders_usd, 0) - COALESCE(p.payments_usd, 0)) > 0.01
```

*Tip on failure output:* Return the primary key (or check date) plus the offending columns and variance, rather than `SELECT *`, so Databricks `--store-failures` tables stay lean and immediately actionable.

### Configuring Singular Tests at Scale

Subfolders inside `tests/` can receive shared configs inside `dbt_project.yml` under **`data_tests:`**:

```yaml
# dbt_project.yml
data_tests:
  my_databricks_project:
    +store_failures: true
    +schema: dbt_test_failures
    finance:
      +severity: error
      +tags: ["finance"]
```

## Custom Generic Tests (Reusable Macros)

The moment you copy-paste the same singular test SQL onto a second model, promote it into a **custom generic test**. Define it inside `tests/generic/` (or `macros/`) using a Jinja `{% test %}` block.

Generic tests take two standard signatures:
- **Column-level**: `{% test my_test(model, column_name, ...) %}` (attached under a column's `data_tests:`)
- **Model-level (table-level)**: `{% test my_test(model, ...) %}` (attached directly under a model's `data_tests:`)

*(Despite the parameter name `model`, dbt passes whatever relation you attach the test to, including sources, seeds, and snapshots.)*

### Example 1: Column-Level Custom Test (Databricks Regex)

```sql
-- tests/generic/test_matches_regex.sql
{% test matches_regex(model, column_name, pattern) %}

SELECT
    {{ column_name }} AS invalid_value
FROM {{ model }}
WHERE {{ column_name }} IS NOT NULL
  AND NOT ({{ column_name }} RLIKE '{{ pattern }}')

{% endtest %}
```

Notice the `IS NOT NULL` filter: just like `unique` and `accepted_values`, ignoring `NULL`s keeps responsibilities clean (pair with `not_null` when nulls should fail).

### Example 2: Column-Level Test With Optional Default Arguments

```sql
-- tests/generic/test_no_future_timestamps.sql
{% test no_future_timestamps(model, column_name, max_skew_minutes=5) %}

SELECT
    {{ column_name }} AS future_timestamp
FROM {{ model }}
WHERE {{ column_name }} > CURRENT_TIMESTAMP() + MAKE_INTERVAL(0, 0, 0, 0, 0, {{ max_skew_minutes }})

{% endtest %}
```

### Example 3: Model-Level Custom Test (Date Range Order)

```sql
-- tests/generic/test_valid_date_range.sql
{% test valid_date_range(model, start_column, end_column) %}

SELECT
    {{ start_column }},
    {{ end_column }}
FROM {{ model }}
WHERE {{ start_column }} IS NOT NULL
  AND {{ end_column }} IS NOT NULL
  AND {{ end_column }} < {{ start_column }}

{% endtest %}
```

### Calling Custom Generic Tests in YAML (dbt 1.10.8+ and v2)

Pass custom macro parameters inside **`arguments:`** (required in dbt v2) and execution options inside **`config:`**:

```yaml
# models/marts/crm/_crm__models.yml
version: 2

models:
  - name: dim_subscriptions
    data_tests:
      - valid_date_range:
          arguments:
            start_column: started_at
            end_column: ended_at
          config:
            severity: error

    columns:
      - name: contact_email
        data_tests:
          - not_null
          - matches_regex:
              arguments:
                pattern: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$"
              config:
                severity: warn

      - name: created_at
        data_tests:
          - no_future_timestamps:
              arguments:
                max_skew_minutes: 10
```

> [!Important]
> **Escape backslashes inside double-quoted YAML strings**: In YAML, `"\\s"` passes `\s` cleanly into Databricks `RLIKE`. Single-quoted YAML strings (`'^[^@\s]+@[^@\s]+\.[^@\s]+$'`) avoid double-escaping altogether.

### Where Custom Generic Tests Are Defined

| Location | Behavior | Best Practice |
| :--- | :--- | :--- |
| `tests/generic/*.sql` | Standard dedicated location for project-specific generic tests | **Recommended default** |
| `macros/*.sql` | Also discovered automatically by dbt | Useful when bundling generic tests inside a shared dbt package |

Inside `tests/generic/`, the `{% test <name>(...) %}` block name (not the filename) determines the YAML test name. Keeping the filename aligned with the test name makes searching faster.

## Selecting, Running, and Debugging Custom Tests

Because dbt infers DAG edges from every `{{ ref() }}` and `{{ source() }}` inside singular tests, `dbt build --select +fct_orders` automatically runs tests touching `fct_orders` right after materializing it.

```bash
# Run only singular tests
dbt test --select test_type:singular

# Run only generic tests (built-in + custom)
dbt test --select test_type:generic

# Run one singular test by filename (no .sql extension)
dbt test --select assert_orders_reconcile_to_payments

# Run tests tied to fct_orders and persist failing rows in Databricks
dbt test --select fct_orders --store-failures

# Inspect the exact SQL Databricks executed for a failing test
cat target/compiled/my_databricks_project/tests/assert_orders_reconcile_to_payments.sql
```

### Handling Cross-Model Tests With `--indirect-selection`

A singular test referencing **both** `fct_orders` and `stg_stripe__payments` normally runs whenever either model is selected (`eager`, the default). If you want `dbt build --select fct_orders` to run tests *only* when all referenced models are inside your selection, pass `--indirect-selection=cautious`.

## Best Practices for Databricks Cost and Reliability

- **Filter large Delta tables by date**: Add a rolling window (`WHERE order_date >= CURRENT_DATE() - 30`) inside reconciliation tests so nightly runs prune partitions instead of scanning multi-year history.
- **Avoid double-scanning in batch tests**: Remember that custom generic tests are **not** combined by dbt v2's `--batch-tests` (only default `unique` and `not_null` tests qualify). Keep custom generic test SQL selective and partition-friendly.
- **Use `severity: warn` while rolling out new checks**: Run a new business rule in `warn` mode for a week to measure real data noise before promoting it to `error` where it blocks downstream Gold marts.
- **Give tests readable names**: Clear singular filenames such as `assert_no_orphan_refunds.sql` tell on-call engineers what broke directly inside Slack or Lakeflow Job alerts.

## Common Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Writing `{% test %}` inside `tests/` instead of `tests/generic/` | Parse error or test ignored | Place generic `{% test %}` blocks under `tests/generic/` (or `macros/`) |
| Adding `WHERE` logic that returns *good* rows instead of *bad* rows | Test always fails on healthy data | Invert predicate so `SELECT` returns only violations |
| Hardcoding exact float equality (`a != b`) | Random false alarms from `0.0000001` rounding | Use `ABS(a - b) > 0.01` tolerance |
| Putting custom arguments outside `arguments:` | Deprecation warning in v1.10+, error in v2 | Nest all macro parameters under `arguments:` |
| Using `SELECT *` in wide-table tests | Bloated `--store-failures` audit tables | Select only keys, offending values, and diff columns |

## Key Takeaways

- **Singular tests check one-off invariants**: Store standalone `SELECT` queries (no `{% test %}` wrapper, no semicolon) in `tests/` for cross-table reconciliations and unique business rules.
- **Custom generic tests eliminate copy-paste**: Define parameterized `{% test %}` macros inside `tests/generic/` using `(model, column_name, ...)` for column checks or `(model, ...)` for table-level checks.
- **Stick to modern YAML syntax**: Call custom generic tests under `data_tests:` with macro parameters inside `arguments:` and execution controls (`severity`, `where`, `store_failures`) inside `config:`.
- **Keep tests fast on Databricks**: Return only keys plus offending columns, bound historical scans with date filters, and roll out noisy rules with `severity: warn` first.
- **Debug via `target/compiled/` and `--store-failures`**: Inspect the exact compiled SQL and failing rows stored in Unity Catalog whenever a test triggers.

> [!Tip]
> **Follow the rule of two for test promotion**: Write a domain check as a singular test in `tests/` the first time you need it; the second time another model needs the same rule, refactor it into a reusable `{% test %}` macro in `tests/generic/`.
