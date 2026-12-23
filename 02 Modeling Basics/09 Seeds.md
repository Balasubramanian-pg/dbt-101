# Seeds

**Seeds** are small, static CSV files stored inside your dbt project's `seeds/` directory. Running `dbt seed` (or `dbt build`) loads each CSV into Databricks as a Unity Catalog Delta table that you can document, test, and reference downstream with `{{ ref('seed_name') }}`.

## When to Use Seeds (and When Not To)

Because seeds live directly inside Git, they work best for tiny reference datasets that change rarely and benefit from pull-request code review. They are a poor substitute for real ingestion pipelines.

| Good Fit for Seeds | Poor Fit for Seeds (Use Ingestion Instead) |
| :--- | :--- |
| Country or currency code mappings (`US` to `United States`) | Raw production exports from databases or SaaS apps |
| Marketing UTM-to-channel lookup tables | CSVs larger than a few megabytes or tens of thousands of rows |
| Internal test-account or bot email exclusion lists | Data updated hourly or daily by business teams |
| Fiscal calendar or custom bucket definitions | Files containing PII, credentials, or sensitive customer records |
| Small static fixtures for testing transformations | Binary formats (Parquet, Avro, JSON) |

> [!Important]
> **Never commit PII or large CSVs as seeds**: Git stores every historical version of a CSV permanently, and `dbt seed` uploads data via batched SQL `INSERT` statements over your Databricks connection. Large files load slowly and bloat repository history.

## Creating and Loading a Seed

Save a CSV file anywhere under `seeds/` (for example, `seeds/marketing/utm_channel_mapping.csv`):

```csv
utm_source,utm_medium,channel_group,is_paid
google,cpc,Paid Search,true
google,organic,Organic Search,false
linkedin,paid_social,Paid Social,true
newsletter,email,Email,false
```

Load it into Databricks with `dbt seed` (or include it automatically as part of `dbt build`):

```bash
# Load every seed file in seeds/
dbt seed

# Load one specific seed and print sample rows in the terminal
dbt seed --select utm_channel_mapping --show

# Drop and recreate the table (required after changing columns or column_types)
dbt seed --select utm_channel_mapping --full-refresh

# Standard pipeline: load seed, test it, and build downstream models
dbt build --select utm_channel_mapping+
```

Just like models, seeds become nodes inside your DAG. Calling `dbt seed` creates `<target.catalog>.<resolved_schema>.utm_channel_mapping` in Unity Catalog.

## Configuring Seeds (`dbt_project.yml` and YAML Properties)

By default, dbt infers column data types from the CSV values and uses `,` as the delimiter. You can override defaults either in `dbt_project.yml` (using the **full folder path** down to the seed name) or in a YAML file inside `seeds/`.

### Key Seed Configuration Options

| Config Key | Purpose | Example |
| :--- | :--- | :--- |
| `schema` | Target Unity Catalog schema for the seed table | `raw_seeds` |
| `file_format` | Databricks table format | `delta` (default) |
| `column_types` | Explicit Databricks SQL types (overrides inference) | `{ postal_code: "string" }` |
| `delimiter` | Custom field separator character | `";"` or `"\|"` |
| `quote_columns` | Whether column names are quoted (preserves casing) | `false` or `true` |
| `persist_docs` | Push YAML descriptions to Unity Catalog comments | `{ relation: true, columns: true }` |
| `full_refresh` | Always drop/recreate instead of truncating | `true` |
| `enabled` | Turn a seed on/off (for example, dev vs prod) | `true` |

### Project-Level Config Example (`dbt_project.yml`)

Notice that the path inside `seeds:` must match the nested directory structure (`marketing` -> `utm_channel_mapping`):

```yaml
# dbt_project.yml
seeds:
  my_databricks_project:
    +schema: raw_seeds
    +file_format: delta
    +quote_columns: false
    +persist_docs:
      relation: true
      columns: true

    marketing:
      utm_channel_mapping:
        +column_types:
          utm_source: string
          utm_medium: string
          channel_group: string
          is_paid: boolean
```

### Preserving Leading Zeros and Typing Safely

Without `column_types`, a column containing values like `07030` or `0041` is often inferred as an integer (`7030` or `41`), silently stripping leading zeros. Force text explicitly:

```yaml
# seeds/ops/_ops__seeds.yml
version: 2

seeds:
  - name: warehouse_locations
    description: "Static mapping of fulfillment warehouse codes and postal codes."
    config:
      delimiter: ","
      column_types:
        warehouse_code: string
        postal_code: varchar(5)   # Preserves leading zeros like '07030'
    columns:
      - name: warehouse_code
        data_tests:
          - not_null
          - unique
      - name: postal_code
        data_tests:
          - not_null
```

> [!Tip]
> **Match exact column casing in `column_types`**: Seed `column_types` keys are **case-sensitive**, regardless of `quote_columns`. If your CSV header reads `Country_Code`, specify `Country_Code:` (not `country_code:`) inside `column_types`.

## Referencing Seeds Downstream

Models read seeds with `{{ ref() }}`, never `{{ source() }}`, because seeds are managed and built by dbt:

```sql
-- models/staging/marketing/stg_ga4__sessions.sql
WITH sessions AS (
    SELECT
        session_id,
        utm_source,
        utm_medium
    FROM {{ source('raw_ga4', 'sessions') }}
),

channel_map AS (
    SELECT
        utm_source,
        utm_medium,
        channel_group,
        is_paid
    FROM {{ ref('utm_channel_mapping') }}
)

SELECT
    s.session_id,
    COALESCE(c.channel_group, 'Unassigned') AS channel_group,
    COALESCE(c.is_paid, false) AS is_paid
FROM sessions AS s
LEFT JOIN channel_map AS c
    ON s.utm_source = c.utm_source
   AND s.utm_medium = c.utm_medium
```

## Updating Seeds: Truncate vs `--full-refresh`

Understanding how `dbt seed` refreshes existing tables prevents frustrating schema errors:

- **Row edits only** (adding, editing, or deleting rows with the exact same headers and types): Running `dbt seed` truncates the existing table and re-inserts all rows from the CSV.
- **Schema or type changes** (adding, removing, or renaming columns, or editing `column_types`): Run `dbt seed --full-refresh` so dbt drops and recreates the Delta table with the new structure.

## Databricks Alternatives for Larger Static Files

Once a file outgrows `dbt seed`, move the file out of Git into cloud storage or a **Unity Catalog Volume** and let Databricks ingest it natively:

| File Scenario | Recommended Databricks Approach |
| :--- | :--- |
| Tiny Git-managed lookup CSV (under a few MB) | **`dbt seed`** (Delta table) |
| Larger ad-hoc CSV/Parquet files in a UC Volume | `streaming_table` or table reading `read_files('/Volumes/...')` |
| Recurring file drops in S3/ADLS/GCS | Databricks **Auto Loader** or idempotent **`COPY INTO`** |
| SaaS / spreadsheet data edited by business users | **Fivetran**, **Airbyte**, or **Lakeflow Connect** (declare as `source()`) |

## Seed Behavior Changes in dbt v2

If you upgrade an existing project from dbt v1 to **dbt v2 (Rust)**, verify these four seed behaviors:

- **Column type inference**: v2 can infer column types slightly differently than Python's `agate` library in v1. If a seed column must stay text/string after upgrading, declare `column_types` explicitly and run `dbt seed --full-refresh`.
- **Trailing commas in CSVs**: In dbt v1, an extra trailing comma (`animal,`) created a bogus empty column. v2 parses trailing commas more cleanly under its stricter specification.
- **No `+sql_header` on seeds**: dbt v2 fails parsing if `+sql_header` is configured on `seeds:` in `dbt_project.yml` (move it to models or tests only).
- **Modern YAML keys**: Use `data_tests:` instead of `tests:` inside seed property YAML files.

## Common Seed Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Omitting folder path in `dbt_project.yml` | `column_types` or config is ignored for nested seed | Include full path (`seeds: project: subfolder: seed_name:`) |
| Wrong casing inside `column_types` | Leading zeros still stripped or type unchanged | Match exact CSV header capitalization |
| Editing CSV headers without `--full-refresh` | Insert column mismatch error on `dbt seed` | Run `dbt seed --select <seed> --full-refresh` |
| Referencing seed with `source()` | `Compilation Error: depends on source not found` | Use `{{ ref('seed_name') }}` |
| Checking huge CSVs into `seeds/` | Slow Git clones and painfully slow SQL inserts | Move file to a UC Volume and use `read_files()` or `COPY INTO` |

## Key Takeaways

- **Seeds are Git-managed static CSV tables**: Store tiny, slow-changing reference lookups in `seeds/` and load them as Unity Catalog Delta tables via `dbt seed` or `dbt build`.
- **Reference seeds with `ref()`**: Because dbt builds and manages seeds as DAG nodes, downstream models read them with `{{ ref('seed_name') }}` rather than `source()`.
- **Pin types explicitly when needed**: Set case-sensitive `column_types` (under the full directory path in `dbt_project.yml` or YAML) to preserve leading zeros and guarantee consistent typing across v1 and v2.
- **Use `--full-refresh` for schema changes**: Row edits reload automatically; adding/removing columns or changing `column_types` requires `dbt seed --full-refresh`.
- **Know when to graduate off seeds**: For large files, frequent business edits, or PII, store files outside Git in Unity Catalog Volumes or use `read_files()`, Auto Loader, or `COPY INTO`.

> [!Tip]
> **Give seeds primary-key tests just like staging models**: Adding `unique` and `not_null` under `data_tests:` in `_seeds.yml` prevents accidental duplicate lookup rows from multiplying revenue or sessions inside downstream joins.
