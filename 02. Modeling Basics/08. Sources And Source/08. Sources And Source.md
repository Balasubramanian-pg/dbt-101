# Sources and source()

In dbt, **sources** declare the raw (Bronze) tables that external ingestion tools load into Databricks. Defining them once in YAML gives you three-level Unity Catalog resolution via `{{ source() }}`, root nodes inside your DAG, data quality tests on raw inputs, and automated **freshness** checks to catch broken ingestion pipelines before dashboards go stale.

## Why Declare Sources Instead of Querying Raw Tables Directly

Hardcoding `bronze.stripe.charges` inside a staging model hides your project's true starting point. Declaring sources in YAML solves four problems at once:

- **Single source of truth**: Change a bronze catalog, schema, or physical table name once in YAML instead of hunting through dozens of SQL files.
- **Complete DAG lineage**: Sources render as green root nodes in dbt docs and VS Code lineage, making ingestion-to-dashboard impact analysis visible.
- **Automated ingestion SLA checks**: `dbt source freshness` (and `dbt freshness` in v2) alerts you when raw data stops arriving on schedule.
- **Environment flexibility**: Jinja expressions (`target.name` or `env_var()`) let dev, CI, and prod point to different bronze catalogs automatically.

## Declaring Sources in YAML on Databricks

On Databricks Unity Catalog, dbt's standard source hierarchy maps cleanly to the three-level namespace:

| dbt Source Property | Databricks Unity Catalog Mapping | Example |
| :--- | :--- | :--- |
| `database` | **Catalog** | `prod_bronze` |
| `schema` | **Schema** | `stripe_raw` |
| `identifier` (defaults to `name`) | **Physical Table or View** | `charges_v2` |

Save source definitions alongside the staging models that read them, typically in `models/staging/<source>/_sources.yml`:

```yaml
# models/staging/stripe/_sources.yml
version: 2

sources:
  - name: raw_stripe
    description: "Raw Stripe billing tables landed hourly by Fivetran."
    database: "{{ 'prod_bronze' if target.name == 'prod' else 'dev_bronze' }}"
    schema: stripe_raw

    # Modern v1.10+ / v2 syntax places freshness and loaded_at_field under config:
    config:
      loaded_at_field: _fivetran_synced
      freshness:
        warn_after: { count: 2, period: hour }
        error_after: { count: 6, period: hour }
        filter: "_fivetran_synced >= CURRENT_TIMESTAMP() - INTERVAL 3 DAYS"

    tables:
      - name: charges
        identifier: stripe_charges_raw   # Decouples dbt logical name from physical table
        description: "One row per payment charge attempt."
        columns:
          - name: id
            description: "Primary Stripe charge ID."
            data_tests:
              - not_null
              - unique
          - name: status
            data_tests:
              - accepted_values:
                  arguments:
                    values: ["succeeded", "pending", "failed"]

      - name: country_lookup
        description: "Static reference table loaded once per quarter."
        config:
          freshness: null   # Disable freshness check on static tables
```

> [!Important]
> **Watch the YAML syntax shift in dbt v1.10+ and v2**: Place `freshness`, `loaded_at_field`, and `loaded_at_query` inside a `config:` block rather than directly on the source/table, use `data_tests:` instead of `tests:`, and wrap generic test parameters under `arguments:` to satisfy strict v2 parsing.

### Key Source YAML Changes (Legacy v1 vs Modern v1.10+ / v2)

| Setting | Legacy v1 Pattern | Modern v1.10+ / v2 Pattern |
| :--- | :--- | :--- |
| Freshness block | Top-level `freshness:` on source/table | Nested under `config: { freshness: ... }` |
| Timestamp column | Top-level `loaded_at_field:` | Nested under `config: { loaded_at_field: ... }` |
| Data quality tests | `tests:` | `data_tests:` |
| Test arguments (e.g., `values`) | Directly under test name | Nested under `arguments:` |
| Table-level disable | `freshness: { warn_after: null, error_after: null }` | `config: { freshness: null }` |

## Referencing Sources with `source()`

Inside staging models, call `{{ source('<source_name>', '<table_name>') }}`:

```sql
-- models/staging/stripe/stg_stripe__charges.sql
WITH source_charges AS (
    SELECT
        id,
        customer_id,
        status,
        amount,
        created,
        _fivetran_synced
    FROM {{ source('raw_stripe', 'charges') }}
)

SELECT
    CAST(id AS STRING) AS charge_id,
    CAST(customer_id AS STRING) AS customer_id,
    LOWER(TRIM(status)) AS charge_status,
    TRY_CAST(amount AS DECIMAL(18, 2)) / 100.0 AS amount_usd,
    CAST(created AS TIMESTAMP) AS created_at,
    _fivetran_synced AS synced_at
FROM source_charges
```

In production, dbt compiles `{{ source('raw_stripe', 'charges') }}` straight to `prod_bronze.stripe_raw.stripe_charges_raw` (using the `identifier:` override automatically).

In Databricks Python (`.py`) models, use `dbt.source()`:

```python
def model(dbt, session):
    dbt.config(materialized="table")
    raw_df = dbt.source("raw_stripe", "charges")
    return raw_df.select("id", "status", "amount")
```

### `source()` vs `ref()`

| Aspect | `source('src', 'table')` | `ref('model')` |
| :--- | :--- | :--- |
| **Targets** | External raw/bronze tables | dbt models, seeds, snapshots |
| **Defined in** | `_sources.yml` | `.sql` / `.py` / `.csv` files |
| **Built by dbt?** | No (read and tested only) | Yes |
| **Where to call it** | **Staging layer only** (`stg_*`) | Any downstream model (`int_*`, `fct_*`, `dim_*`) |

> [!Tip]
> **Restrict `source()` to staging models**: Reading each raw source inside exactly one `stg_*` model isolates upstream schema quirks in one place. If a bronze column is renamed later, you fix one staging file rather than ten mart files.

## Monitoring Ingestion SLAs with Source Freshness

Freshness checks verify that the newest timestamp in a raw table falls within your expected delay tolerance (`warn_after` and `error_after`, using `minute`, `hour`, or `day`):

```bash
# Check freshness on all configured sources (writes target/sources.json)
dbt source freshness

# Check freshness for one source or table
dbt source freshness --select source:raw_stripe.charges

# Run a production build ONLY if upstream sources received fresh data
dbt build --select source_status:fresher+ --state ./prod_artifacts

# dbt v2: unified freshness check across sources and models (writes target/freshness.json)
dbt freshness
```

### Three Freshness Options Worth Knowing

- **Warehouse metadata (no `loaded_at_field`)**: When `loaded_at_field` is omitted on supported platforms (including Databricks Delta tables), dbt can check table metadata directly without running a full table scan, saving SQL Warehouse compute.
- **`filter` clause**: Narrow `MAX(loaded_at_field)` scans to recent partitions (for example, `_fivetran_synced >= CURRENT_TIMESTAMP() - INTERVAL 3 DAYS`) so checking billion-row bronze tables stays fast and cheap.
- **`loaded_at_query`**: Use a custom SQL expression when the raw table lacks a single clean ingestion timestamp column (for example, combining two columns or inspecting Delta `_metadata.file_modification_time`).

## Testing Raw Sources Safely

`dbt build` automatically executes source tests right before building downstream staging models, acting as a gatekeeper for corrupt ingestion loads. Apply tests pragmatically:

- **Good source tests**: Check for unexpected `not_null` keys, broken enum values, or severe schema anomalies using `severity: warn` when raw vendor payloads are occasionally messy.
- **Keep deduplication-dependent tests in staging**: Append-only CDC or Fivetran history tables legitimately contain multiple rows per ID until staging deduplicates them with `QUALIFY ROW_NUMBER()`, so a `unique` test belongs *after* deduplication rather than on raw CDC bronze.

## Databricks-Specific Source Patterns

- **Unity Catalog permissions**: Your developer user or CI/CD Service Principal needs `USE CATALOG`, `USE SCHEMA`, and `SELECT` on every bronze catalog and schema declared in `_sources.yml`.
- **Auto Loader metadata columns**: Raw Delta tables loaded by Databricks Auto Loader often include `_rescued_data` (malformed JSON/extra columns) and `_metadata.file_modification_time`. Surface or alert on non-null `_rescued_data` rows in staging or tests so silent ingestion drift never goes unnoticed.
- **Raw files in Volumes**: `source()` expects a registered Unity Catalog table or view. If raw CSV, JSON, or Parquet files sit un-tabled inside a Unity Catalog Volume, ingest them with a `dbt-databricks` `streaming_table` reading `read_files('/Volumes/...')`, then reference that model downstream with `ref()`.

## Common Source Mistakes

| Mistake | Consequence | Fix |
| :--- | :--- | :--- |
| Calling `source()` in multiple mart models | Duplicates cleaning logic and scatters schema fixes | Create one `stg_*` model per source and `ref()` it everywhere else |
| Running unpartitioned freshness scans on huge tables | Slow checks and wasted Photon DBUs | Add a date `filter:` or rely on metadata freshness |
| Putting strict `unique` tests on raw CDC tables | Constant false-positive failures before deduplication | Test `unique` on deduplicated staging output instead |
| Leaving `freshness:` outside `config:` in dbt v2 | Parse error or deprecation warning | Nest `freshness` and `loaded_at_field` under `config:` |
| Hardcoding `prod_bronze` in dev/CI | Risky cross-environment reads or permission failures | Parameterize `database:` with `target.name` or `env_var()` |

## Key Takeaways

- **Sources register raw Bronze tables in YAML**: Declare Unity Catalog `database` (catalog), `schema`, and optional `identifier` once in `models/staging/<source>/_sources.yml` to turn raw tables into tracked DAG root nodes.
- **Use modern config placement**: Nest `freshness`, `loaded_at_field`, and `loaded_at_query` under `config:`, use `data_tests:` instead of `tests:`, and wrap generic test parameters under `arguments:`.
- **Isolate `source()` to staging**: Read each raw table through exactly one `stg_*` model so downstream models always use `ref()` and stay shielded from vendor schema quirks.
- **Cut cost on freshness checks**: Pair `warn_after` / `error_after` SLAs with a `filter:` clause (or warehouse metadata checks), and gate downstream runs with `source_status:fresher+` when useful.
- **Know when to test**: Use source tests to catch broken vendor loads early, and save `unique` tests for after staging deduplicates raw CDC rows.

> [!Tip]
> **Check `_rescued_data` on Databricks Bronze sources**: If your raw Delta tables are populated by Auto Loader, add a warning-level test checking for rows where `_rescued_data IS NOT NULL` so unexpected upstream JSON keys or type mismatches alert your team immediately.
