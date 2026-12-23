# Test Severity, Thresholds, and Stored Failures

By default, a single bad row fails a dbt test with an **error**, halting downstream models inside `dbt build` and discarding the failing rows after printing a count. Real production pipelines need finer control: graduating noisy checks from warnings to errors, tolerating minor rounding or known edge cases with row-count thresholds, and saving failing records into Databricks so on-call engineers can inspect the root cause immediately.

## Severity: `error` vs `warn`

Every data test uses `severity` to decide whether a failure blocks the pipeline or merely logs a warning:

| Setting | Status in Logs / `run_results.json` | Downstream Models in `dbt build` | Exit Code |
| :--- | :--- | :--- | :--- |
| **`error`** (default) | `FAIL` | **Skipped** (blocks bad data) | Non-zero (job fails) |
| **`warn`** | `WARN` | **Continue running** | `0` (job stays green) |

### Practical Rule of Thumb

- **Use `error`** when a failure makes dashboard numbers flatly wrong (duplicate primary keys, negative revenue, null customer IDs in Gold marts).
- **Use `warn`** temporarily when introducing a brand-new check on messy historical data, or for informational checks where a human must judge whether to halt publishing.

> [!Important]
> **Avoid "forever warnings"**: A test set to `severity: warn` never blocks `dbt build` at any failure count. Audit `target/manifest.json` regularly for forgotten `warn` tests and promote them back to `error` once upstream issues are cleaned up.

## Thresholds: `error_if`, `warn_if`, `fail_calc`, and `limit`

Rather than failing on a single stray row inside a 100-million-row table, configure numeric thresholds using SQL comparison expressions (`"!=0"`, `">10"`, `">=500"`). Both `error_if` and `warn_if` default to `"!=0"`.

### Exact Evaluation Order

```text
If severity == 'error':
    1. Evaluate error_if  --> if TRUE, return ERROR (halt downstream)
    2. Evaluate warn_if   --> if TRUE, return WARN  (continue)
    3. Otherwise          --> return PASS

If severity == 'warn':
    1. Skip error_if completely!
    2. Evaluate warn_if   --> if TRUE, return WARN  (continue)
    3. Otherwise          --> return PASS
```

### Example: Progressive Thresholds on a Large Mart

```yaml
# models/marts/finance/_finance__models.yml
version: 2

models:
  - name: fct_orders
    columns:
      - name: customer_id
        data_tests:
          - relationships:
              arguments:
                to: ref('dim_customers')
                field: customer_id
              config:
                severity: error
                warn_if: ">0"         # Warn on 1 to 100 orphaned orders
                error_if: ">100"      # Fail the build above 100 orphaned orders
                where: "order_date >= CURRENT_DATE() - 7"
                limit: 1000           # Cap returned/stored failing rows
```

### Understanding `fail_calc` and `limit`

| Config Key | Default | What It Changes |
| :--- | :--- | :--- |
| **`error_if`** | `"!=0"` | Condition on the test result that triggers `ERROR` (only when `severity: error`) |
| **`warn_if`** | `"!=0"` | Condition on the test result that triggers `WARN` |
| **`fail_calc`** | `"count(*)"` | Aggregation applied to returned rows (e.g., `"sum(n_records)"` to count total duplicate rows rather than distinct duplicate IDs) |
| **`limit`** | *(none)* | Maximum number of failing rows returned or saved (keeps queries and audit tables fast) |
| **`where`** | *(none)* | Predicate wrapped around the tested relation to filter rows (great for Delta partition pruning) |

*Note on dbt v2 `--batch-tests`:* Adding `severity`, `error_if`, `warn_if`, `fail_calc`, `limit`, `where`, `store_failures`, or `store_failures_as` excludes that test from batching; only default-configured `unique` and `not_null` tests on the same model batch together.

## Storing Failing Rows (`store_failures` and `store_failures_as`)

Normally, dbt prints `"Got 14 results, configured to fail if !=0"` without showing *which* 14 rows broke. Enabling **`store_failures`** writes the exact failing records into a Databricks table (or view) so you can query them immediately without re-running the test.

### Enabling Stored Failures (CLI vs Config)

```bash
# Store failures for this run only (for tests without explicit false config)
dbt test --select fct_orders --store-failures
dbt build --select +fct_orders --store-failures
```

Inside YAML or a singular test, explicit `true`/`false` overrides the `--store-failures` CLI flag:

```yaml
# Specific test in YAML
columns:
  - name: order_id
    data_tests:
      - unique:
          config:
            store_failures: true
            store_failures_as: table   # 'table' (default), 'view', or 'ephemeral'
```

Set project-wide defaults inside `dbt_project.yml` under **`data_tests:`**:

```yaml
# dbt_project.yml
data_tests:
  my_databricks_project:
    +store_failures: true
    +store_failures_as: table
    +schema: dbt_test_failures   # Overrides default dbt_test__audit suffix
```

### Where Stored Failures Land in Unity Catalog

- **Default schema**: `<target.schema>_dbt_test__audit` (for example, `dev.analytics_alice_dbt_test__audit.unique_fct_orders_order_id`).
- **Custom schema**: Set `+schema:` under `data_tests:` in `dbt_project.yml` (remember `generate_schema_name` applies just like models).
- **Unity Catalog permissions**: Developers and CI/CD Service Principals need `CREATE SCHEMA` permission on `target.catalog` (or pre-created audit schemas with `CREATE TABLE` / `MODIFY`). Without it, Databricks raises a `PERMISSION_DENIED` error even if the user owns their main dev schema.

> [!Important]
> **Stored failure tables overwrite on every run and may contain PII**: dbt replaces each failure table each time that test executes, so treat it as a current triage snapshot rather than a historical log. Restrict Unity Catalog `SELECT` grants on your audit schema because failing rows often expose customer emails, IDs, or transaction details.

## Auditing Silent Warnings and Reviewing Failures

Query `target/manifest.json` periodically to spot tests stuck on `severity: warn` or high `error_if` thresholds:

```bash
# Quick check listing every test configured with severity == 'warn'
python -c "
import json
m = json.load(open('target/manifest.json'))
for k, v in m['nodes'].items():
    if v['resource_type'] == 'test' and v['config'].get('severity') == 'warn':
        print(v['name'], v['config'].get('warn_if'))
"
```

When a failure table exists in Databricks, inspect it directly:

```sql
SELECT *
FROM prod.dbt_test_failures.unique_fct_orders_order_id
LIMIT 50;
```

## Common Pitfalls

| Mistake | What Happens | Fix |
| :--- | :--- | :--- |
| Setting `severity: warn` with `error_if: ">10"` | `error_if` is silently ignored; test never fails | Set `severity: error` alongside `warn_if` and `error_if` |
| Turning on `store_failures: true` globally on huge tables without `limit` | Massive Delta audit tables filled with millions of failing rows | Pair with `limit:` or enable only on targeted tests / `--store-failures` |
| Forgetting `CREATE SCHEMA` grant for `*_dbt_test__audit` | `PERMISSION_DENIED` during `dbt test --store-failures` | Pre-create audit schema or grant `CREATE SCHEMA` in Unity Catalog |
| Assuming `store_failures` keeps history | Yesterday's failures vanish on tonight's run | Snapshot or log results into an observability table if trends matter |
| Mixing `store_failures: false` with `store_failures_as: table` | `store_failures_as` overrides `false` and still stores failures | Remove `store_failures_as` when disabling storage |

## Key Takeaways

- **Control blast radius with `severity`**: `error` blocks downstream models in `dbt build`; `warn` logs issues while keeping the pipeline green.
- **Know threshold precedence**: With `severity: error`, dbt checks `error_if` first and `warn_if` second; with `severity: warn`, `error_if` is skipped completely.
- **Use `where`, `limit`, and `fail_calc` for scale**: Filter large Delta tables to recent partitions, cap stored failure rows, and aggregate counts precisely.
- **Use `--store-failures` for fast triage**: dbt writes offending rows to `<target.schema>_dbt_test__audit` (or your custom `+schema:`), overwriting on each run.
- **Secure audit schemas and prune stale warnings**: Lock down Unity Catalog grants on failure tables (PII risk) and audit `manifest.json` so temporary `warn` rules eventually graduate back to `error`.

> [!Tip]
> **Use progressive tightening for legacy tables**: When onboarding tests onto messy historical data, set `severity: error`, `warn_if: ">0"`, and `error_if` slightly above today's known baseline so pipelines stay protected against sudden spikes while you lower the threshold toward zero.
