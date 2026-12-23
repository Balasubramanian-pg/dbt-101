# What dbt Is: The T in ELT and How It Compiles SQL for Databricks

dbt (data build tool) is a transformation framework that helps data teams build, test, document, and deploy analytics pipelines using SQL and optional Python inside a cloud data platform such as Databricks. It brings software engineering workflows to analytics code while delegating all storage and compute directly to Databricks.

## What dbt Is

dbt solves the "spaghetti SQL" problem where business logic gets scattered across dozens of BI dashboards, scheduled notebooks, and undocumented stored procedures. It establishes *analytics engineering*, a discipline bridging data engineers (who manage ingestion and infrastructure) and data analysts (who interpret metrics and build dashboards).

- **Version control and collaboration**: Models, tests, and documentation live as plain text files in Git with pull requests and code reviews.
- **Modularity and DRY logic**: *DRY (Don't Repeat Yourself)* means reusing SQL snippets through Jinja macros and shared packages instead of copy-pasting business rules.
- **Automated testing and lineage**: Built-in data quality tests and dependency graphs stop bad data from spreading silently.
- **Environment isolation**: The exact same code compiles safely into separate `dev`, `staging`, and `prod` environments without editing SQL.

> [!Important]
> **What dbt does not do**: dbt does not extract data, load data, store data, or execute heavy transformations on your laptop. It compiles your code into Databricks SQL and sends those statements to Databricks to run.

## ETL vs ELT and Why dbt Is the T

Traditional **ETL** (Extract, Transform, Load) reshapes raw data on a separate external server before loading it into an expensive, rigid data warehouse. Modern **ELT** (Extract, Load, Transform) copies raw data directly into elastic cloud lakehouse storage first, then transforms it inside the platform using scalable SQL compute.

| Dimension | Traditional ETL | Modern ELT with dbt on Databricks |
| :--- | :--- | :--- |
| **Order of operations** | Extract, transform externally, then load | Extract and load raw data, then transform in place |
| **Where transformations run** | Separate ETL server or appliance | Inside Databricks SQL Warehouses (Photon) |
| **Raw data availability** | Often dropped or aggregated before loading | Preserved intact in Delta Lake or Iceberg |
| **Schema or logic changes** | Expensive; may require re-extracting sources | Easy; modify SQL and rebuild models from raw data |
| **Scalability** | Bottlenecked by external transform servers | Scales elastically with lakehouse compute |

### Where dbt Fits in the Modern Stack

- **E and L (Ingestion)**: Tools such as Fivetran, Airbyte, Databricks Auto Loader, or Lakeflow Connect land raw tables.
- **T (Transformation)**: **dbt** converts raw landed tables into clean, tested, business-ready models.
- **Orchestration (Scheduling)**: Databricks Lakeflow Jobs, Airflow, Dagster, Prefect, or the dbt platform scheduler trigger runs.
- **Serving (Consumption)**: BI tools (Databricks AI/BI Dashboards, Power BI, Tableau, Looker), ML pipelines, AI agents, and reverse ETL read the final Gold tables.

## How dbt Fits With Databricks

dbt uses a pluggable **adapter architecture**. Core dbt manages project structure, dependency resolution, and CLI workflows, while the adapter translates dbt logic into platform-specific SQL dialects and DDL/DML commands.

The official co-engineered adapter is `dbt-databricks`. Built on Spark SQL foundations, it adds native support for core Databricks Lakehouse capabilities:

- **Unity Catalog**: Three-level namespaces formatted as `catalog.schema.table` (for example, `prod.silver.stg_orders`).
- **Compute engines**: Serverless, Pro, and Classic Databricks SQL Warehouses accelerated by the vectorized **Photon** engine, plus all-purpose or job clusters when needed.
- **Open table formats**: **Delta Lake** by default, with support for **Apache Iceberg** and UniForm Delta tables.
- **Physical optimizations**: Liquid clustering (`liquid_clustered_by`), partitioning, table properties, tags, row filters, and column masks.
- **Native Databricks objects**: Managed streaming tables and materialized views inside the dbt DAG.
- **Authentication**: Personal access tokens, OAuth (U2M and M2M), or service principals over HTTPS.

### Anatomy of a dbt Project

A dbt project is a Git-tracked directory of SQL, YAML, and configuration files:

```text
my_databricks_project/
  dbt_project.yml       # Project name, paths, vars, and default configs
  models/
    staging/            # Light cleaning, 1:1 with raw sources (stg_*)
      sources.yml       # Declarations for raw bronze tables
      stg_orders.sql
      schema.yml        # Column descriptions and generic tests
    intermediate/       # Shared joins and complex logic (int_*)
    marts/              # Business-ready fact and dimension models (fct_*, dim_*)
      fct_orders.sql
  macros/               # Reusable Jinja SQL functions
  tests/                # Singular custom SQL data quality tests
  seeds/                # Small static CSV lookup files loaded as tables
  snapshots/            # SCD Type 2 history tracking for mutable rows
  target/               # Auto-generated compiled SQL, run SQL, and JSON artifacts
```

Connection details live in `profiles.yml`, normally stored outside Git so credentials never get committed:

```yaml
my_databricks_project:
  target: dev
  outputs:
    dev:
      type: databricks
      catalog: dev
      schema: analytics_alice
      host: dbc-12345678-abcd.cloud.databricks.com
      http_path: /sql/1.0/warehouses/abcdef1234567890
      token: "{{ env_var('DATABRICKS_TOKEN') }}"
      threads: 4
    prod:
      type: databricks
      catalog: prod
      schema: core
      host: dbc-12345678-abcd.cloud.databricks.com
      http_path: /sql/1.0/warehouses/0987654321fedcba
      auth_type: oauth
      threads: 8
```

## Medallion Architecture and dbt Layering

Databricks organizes data into Bronze, Silver, and Gold layers. dbt maps cleanly onto those layers using structured model folders and naming conventions:

- **Bronze / Raw (`source()`)**: Raw tables written by ingestion tools. Declared in `sources.yml` and read with `{{ source('raw', 'orders') }}`. dbt reads and tests sources but never builds them.
- **Staging (Silver entry, `stg_*`)**: One staging model per source table. Handles renaming, type casting, simple deduplication, and timestamp standardization. Usually materialized as `view`.
- **Intermediate (Silver core, `int_*`)**: Joins staging models and isolates complex business rules so final marts stay readable. Often materialized as `ephemeral`, `view`, or `table`.
- **Marts (Gold, `fct_*` and `dim_*`)**: Analysis-ready fact tables (events and transactions) and dimension tables (entities such as customers or products), organized by domain (finance, sales, marketing). Usually materialized as `table`, `incremental`, or `materialized_view`.

> [!Tip]
> **Never hardcode table names**: Always reference upstream tables with `{{ source() }}` and `{{ ref() }}` so dbt builds the dependency graph automatically and switches between `dev` and `prod` catalogs without code changes.

## How dbt Compiles SQL for Databricks

You write `SELECT` statements mixed with Jinja config blocks and references. Databricks never receives Jinja; it receives pure, valid Databricks SQL wrapped in DDL or DML statements.

### The Six-Step Compilation Pipeline

1. **Parse project metadata**: dbt reads `dbt_project.yml`, `profiles.yml`, model files, YAML configs, macros, sources, and packages to build an internal map of resources and target Unity Catalog locations.
2. **Resolve dependencies and build the DAG**: dbt scans every `{{ ref() }}` and `{{ source() }}` call to build a *Directed Acyclic Graph (DAG)*, checks for missing references or circular loops, and computes a valid execution order.
3. **Render Jinja templates**: dbt evaluates Jinja expressions (`{{ ... }}` for outputting text or resolved names), control flow (`{% ... %}` for `if/else` and `for` loops), and comments (`{# ... #}`, stripped before execution). The resulting pure `SELECT` query is saved to `target/compiled/`.
4. **Wrap `SELECT` in Databricks DDL/DML**: Using `dbt-databricks` materialization macros, dbt wraps the compiled `SELECT` in a full Databricks command such as `CREATE OR REPLACE TABLE ... USING DELTA AS` or `MERGE INTO`. The runnable SQL is saved to `target/run/`.
5. **Execute against Databricks**: dbt opens a connection to the SQL Warehouse, submits statements in DAG order (running independent branches in parallel up to `threads`), and attaches **query tags** so compute cost can be traced back to specific models.
6. **Write artifacts**: dbt outputs `target/manifest.json` (complete DAG, code, configs, and lineage) and `target/run_results.json` (status, timing, and error details).

### Common dbt CLI Commands

| Command | What It Compiles and Does | Executes DDL/DML on Databricks? |
| :--- | :--- | :--- |
| `dbt debug` | Verifies workspace host, HTTP path, auth, and connection | No (connectivity check only) |
| `dbt compile` | Parses, builds DAG, renders Jinja, writes `target/compiled/` | No (unless introspective macros run) |
| `dbt run` | Compiles and executes models from `target/run/` | Yes |
| `dbt test` | Compiles tests into `SELECT` queries checking for violating rows | Read-only queries |
| `dbt build` | Runs seeds, models, snapshots, and tests in strict DAG order | Yes (halts downstream on failure) |
| `dbt docs generate` | Builds documentation site data and lineage artifacts | Metadata query for `catalog.json` |

### Before-and-After Compilation Example

**What you write** (`models/marts/fct_completed_orders.sql`):

```sql
{{ config(
    materialized='table',
    file_format='delta',
    liquid_clustered_by=['order_date']
) }}

SELECT
    order_id,
    customer_id,
    order_date,
    order_amount_usd
FROM {{ ref('int_orders') }}
WHERE order_status = 'completed'
```

**What dbt writes to `target/compiled/`** (pure `SELECT`, resolved for `prod`):

```sql
SELECT
    order_id,
    customer_id,
    order_date,
    order_amount_usd
FROM prod.silver.int_orders
WHERE order_status = 'completed'
```

**What dbt writes to `target/run/` and executes on Databricks**:

```sql
CREATE OR REPLACE TABLE prod.gold.fct_completed_orders
USING DELTA
CLUSTER BY (order_date)
AS (
    SELECT
        order_id,
        customer_id,
        order_date,
        order_amount_usd
    FROM prod.silver.int_orders
    WHERE order_status = 'completed'
)
```

Switch `--target dev` at the command line, and dbt leaves the source file untouched while compiling `FROM dev.analytics_alice.int_orders` and creating `dev.analytics_alice.fct_completed_orders`.

```bash
dbt compile --target prod
dbt build --select fct_completed_orders --target dev
```

## Materializations on Databricks

A *materialization* tells dbt what physical object (if any) to build in Databricks and what DDL/DML wrapper to generate around your `SELECT`.

| Materialization | Compiled Databricks SQL Pattern | Storage Cost | Best Used For |
| :--- | :--- | :--- | :--- |
| `view` | `CREATE OR REPLACE VIEW ... AS (...)` | None | Lightweight staging models |
| `table` | `CREATE OR REPLACE TABLE ... USING DELTA AS (...)` | Full copy | Small to medium Gold marts queried often |
| `incremental` | `MERGE INTO`, `INSERT INTO`, or partition/predicate replace | Full copy (cheaper writes) | Large append-heavy or frequently updated tables |
| `ephemeral` | Injected as a `WITH` CTE in downstream models | None | Tiny reusable transformations |
| `materialized_view` | `CREATE OR REFRESH MATERIALIZED VIEW ...` | Managed copy | Databricks-managed scheduled refreshes |
| `streaming_table` | `CREATE OR REFRESH STREAMING TABLE ...` | Managed copy | Continuous ingestion from Volumes (`read_files`) |

### How Incremental Models Compile

On the first run (or with `--full-refresh`), an incremental model builds a full table. On subsequent runs, `is_incremental()` returns `true` and filters the input down to only new or changed rows:

```sql
{{ config(
    materialized='incremental',
    unique_key='order_id',
    incremental_strategy='merge'
) }}

SELECT
    order_id,
    customer_id,
    order_status,
    updated_at
FROM {{ ref('stg_orders') }}

{% if is_incremental() %}
WHERE updated_at >= (SELECT MAX(updated_at) FROM {{ this }})
{% endif %}
```

Supported `incremental_strategy` options on Databricks include:

- **`merge`** (default on Delta Lake): Compiles a `MERGE INTO` statement matching on `unique_key` to update existing rows and insert new ones atomically.
- **`append`**: Compiles `INSERT INTO` without checking for duplicates (fast for immutable event logs).
- **`insert_overwrite`**: Dynamically replaces entire affected partitions.
- **`replace_where`**: Uses Delta Lake predicate-based atomic replacement (`REPLACE WHERE`).
- **`delete+insert`**: Deletes matching keys or partitions, then inserts fresh rows.
- **`microbatch`**: Processes time-windowed batches independently for clean backfills and retries.

dbt also supports **Python models** (`.py` files) executed via PySpark on Databricks compute for tasks that are awkward in SQL, such as ML scoring or specialized libraries, while keeping them connected to SQL models in the same DAG via `dbt.ref()`.

> [!Important]
> **Avoid duplicate keys in incremental merges**: Delta Lake `MERGE INTO` fails if the incoming source batch contains two rows with the same `unique_key` matching a single target row. Always deduplicate your source batch before merging.

## dbt Core vs the dbt Fusion Engine

dbt compilation has evolved from pure Jinja string substitution into full dialect-aware static analysis.

| Dimension | Traditional dbt Core (Python) | dbt Fusion Engine (Rust / dbt v2) |
| :--- | :--- | :--- |
| **Compilation model** | Just-in-time (JIT) Jinja string substitution | Ahead-of-time (AOT) dialect-native SQL parsing |
| **SQL awareness** | Treats SQL mostly as opaque text strings | Builds a full logical representation of Databricks SQL |
| **Error detection** | Fails on Databricks after consuming compute | Catches syntax, column, and type errors locally in milliseconds |
| **Compilation speed** | Baseline Python parsing speed | Significantly faster (reported up to roughly 30x faster) |
| **Lineage depth** | Model-level lineage by default | Automatic column-level lineage |
| **Cost optimization** | Relies on manual selectors and CI logic | State-aware orchestration skips unchanged models |

Fusion also switches safely between strict static analysis and fallback execution when a model relies on introspective warehouse queries (for example, fetching live distinct column values from Databricks during compilation).

## Testing, Documentation, Governance, and Gotchas

### How Tests Compile

Every dbt test (generic tests such as `unique`, `not_null`, `accepted_values`, and `relationships`, plus custom singular tests in `tests/`) compiles into a `SELECT` query that searches for invalid records. Zero returned rows means the test passes; any returned row fails the test.

```sql
-- Example compiled singular test: fails if any row is returned
SELECT
    order_id,
    order_amount_usd
FROM prod.gold.fct_completed_orders
WHERE order_amount_usd < 0
```

### Unity Catalog Integration and Cost Visibility

- **Documentation sync**: Enabling `persist_docs` writes YAML model and column descriptions straight into Unity Catalog table and column comments inside Databricks Explorer.
- **Governance as code**: `dbt-databricks` supports managing Unity Catalog grants, tags, row filters, and column masks alongside model configs.
- **Query tags**: dbt-databricks attaches metadata tags to executed queries so platform teams can tie Databricks DBU consumption back to specific dbt projects and models.

### Common Pitfalls to Avoid

- **Do not use `SELECT *` in mart models**: List columns explicitly so upstream schema additions do not silently alter or break BI dashboards.
- **Do not build heavy joins as views**: Materialize frequently queried Gold marts as `table`, `incremental`, or `materialized_view` to keep dashboards fast and Photon spend predictable.
- **Plan for schema drift**: Configure `on_schema_change` on incremental models (`fail`, `append_new_columns`, or `sync_all_columns`) so new source columns behave predictably.
- **Prefer `dbt build` in production**: Running `dbt build` interleaves models and tests in DAG order, preventing bad upstream data from cascading into downstream Gold tables.

## Key Takeaways

- **dbt is the T in ELT**: It brings Git, modularity, testing, and CI/CD to SQL transformations while Databricks handles Delta/Iceberg storage, Unity Catalog governance, and Photon compute.
- **Jinja never reaches Databricks**: dbt parses metadata, constructs the DAG from `source()` and `ref()`, renders Jinja into pure `SELECT` queries (`target/compiled/`), wraps them in Databricks DDL/DML (`target/run/`), and executes them in parallel order.
- **Materializations choose the SQL wrapper**: Use `view` for staging, `table` or `materialized_view` for Gold marts, `incremental` (often Delta `MERGE INTO`) for large datasets, `ephemeral` for lightweight CTE helpers, and `streaming_table` for continuous ingestion.
- **Fusion changes compilation economics**: Traditional dbt Core substitutes text strings via Jinja, while the Rust-based dbt Fusion engine parses Databricks SQL ahead of time for fast local error checks, column-level lineage, and state-aware compute savings.
- **Tests are just `SELECT` queries**: A test passes only when zero failing rows come back from Databricks.

> [!Tip]
> **Inspect your `target/` folder regularly**: Whenever a dbt model behaves unexpectedly on Databricks, compare the exact file in `target/compiled/` against `target/run/` to see the precise DDL, DML, and Unity Catalog table names dbt generated.
