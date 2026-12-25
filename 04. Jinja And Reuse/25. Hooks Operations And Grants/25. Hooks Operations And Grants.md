# Hooks, Operations, and Grants

Models transform data through `SELECT` statements, yet real Databricks pipelines also need operational SQL around those builds: granting Unity Catalog permissions, updating table statistics, applying row filters, writing audit logs, or dropping expired CI schemas. dbt handles these side effects through three mechanisms: **`grants`** (declarative permissions), **hooks** (lifecycle SQL triggers), and **operations** (standalone macro executions).

## Choosing the Right Tool

Prefer the most structured, least surprising tool for each job:

| Mechanism | Purpose | Runs Automatically? | Best Databricks Use Case |
| :--- | :--- | :--- | :--- |
| **`grants` config** | Declarative Unity Catalog permissions | Yes (right after build) | Granting `SELECT` (and revoking stale access) on tables/views |
| **`pre_hook` / `post_hook`** | Custom SQL immediately before/after a node | Yes (per model/seed/snapshot) | Custom `ALTER TABLE` rules, `ANALYZE TABLE`, row-level policies |
| **`on-run-start` / `on-run-end`** | Project-wide SQL at start/end of a command | Yes (on `build`, `run`, `test`, `compile`, `docs generate`) | Run-level audit tables, logging `results`, global setup |
| **`dbt run-operation`** | Standalone macro executed on demand | No (invoked explicitly) | Scheduled `VACUUM`/`OPTIMIZE`, dropping old PR schemas, one-off admin tasks |

## 1. Grants: Unity Catalog Permissions as Code

Whenever you need to manage table or view access in Unity Catalog, use dbt's built-in **`grants:`** config instead of writing raw `GRANT SELECT ...` inside a `post_hook`. dbt compiles `grants:` into a structured diff, applies only needed permission changes, and **revokes** access automatically if you remove a group from YAML later.

### Model-Level and Folder-Level Grants

```yaml
# dbt_project.yml
models:
  my_databricks_project:
    marts:
      +grants:
        select: ["bi_service_principal", "analytics_readers"]

      finance:
        # Adding '+' before a privilege merges with parent grants instead of replacing them
        +grants:
          +select: ["finance_analysts"]
```

Override on a single model in YAML (or inside `{{ config(...) }}`):

```yaml
# models/marts/finance/_finance__models.yml
version: 2

models:
  - name: fct_revenue
    config:
      grants:
        select: ["finance_executives", "bi_service_principal"]
```

### Important Unity Catalog Permissions Rules

- **Inherit where possible**: In Unity Catalog, granting `USE CATALOG`, `USE SCHEMA`, and `SELECT` at the **schema** level (`prod_gold.finance`) is cleaner than repeating model-level grants on 80 tables. Reserve dbt `grants:` for tables with narrower exceptions.
- **Keep `prod` read-only for developers**: Developers should have write access only inside `dev` catalogs and read-only access (at most) inside `prod`, while the CI/CD Service Principal owns production writes.
- **Account for privilege inheritance and ABAC**: Remember that Unity Catalog checks parent catalog/schema privileges (`USE CATALOG`, `USE SCHEMA`) before object-level `SELECT` takes effect. For tag-driven access at scale, consider Unity Catalog ABAC grant policies.
- **Mind `grants:` replacement behavior**: Setting `select: ["group_b"]` on a child model *replaces* the parent's `select` list (and revokes `group_a`!). Use **`+select:`** in `dbt_project.yml` when you want to *append* to the inherited list.

> [!Tip]
> **Prefer `grants:` over `post_hook` for permissions**: Unlike raw `GRANT` SQL in a `post_hook`, dbt's `grants:` config tracks desired state declaratively, skips redundant grants, and revokes removed principals automatically.

## 2. Hooks: Lifecycle SQL Triggers

**Hooks** execute custom SQL snippets (or macros that return SQL) at exact points during a dbt invocation:

```text
on-run-start
    |
    v
[ per node:  pre_hook  -->  CREATE/MERGE model  -->  post_hook  -->  grants ]
    |
    v
on-run-end  (has extra context: `results` and `schemas`)
```

### Resource-Level Hooks (`pre_hook` and `post_hook`)

Attach `pre_hook` and `post_hook` in `dbt_project.yml`, YAML, or `{{ config() }}`. They run before and after individual **models**, **seeds**, or **snapshots**.

```sql
-- models/marts/finance/fct_orders.sql
{{ config(
    materialized='incremental',
    unique_key='order_id',
    post_hook=[
        "{{ 'ANALYZE TABLE ' ~ this ~ ' COMPUTE STATISTICS FOR ALL COLUMNS' if target.name == 'prod' else 'SELECT 1' }}"
    ]
) }}

SELECT
    order_id,
    customer_id,
    order_amount_usd
FROM {{ ref('int_orders_enriched') }}
```

Two important behaviors to remember:
- **Hooks are additive lists**: Defining `post_hook` in `dbt_project.yml` *and* inside a model file executes **both** (project-level hooks run first, followed by model-level hooks).
- **Skip redundant `OPTIMIZE` / `VACUUM` on managed tables**: Databricks **Predictive Optimization** handles `OPTIMIZE` and `VACUUM` automatically on Unity Catalog managed Delta tables. Putting `OPTIMIZE` in every model's `post_hook` slows down builds and inflates SQL Warehouse costs.

### Project-Level Hooks (`on-run-start` and `on-run-end`)

Declare run-level hooks in `dbt_project.yml`. They trigger on `dbt build`, `dbt run`, `dbt test`, `dbt seed`, `dbt snapshot`, `dbt compile`, and `dbt docs generate`.

```yaml
# dbt_project.yml
on-run-start:
  - "{% if target.name == 'prod' %}CREATE TABLE IF NOT EXISTS prod_ops.monitoring.dbt_run_audit (run_id STRING, node_id STRING, status STRING, exec_time DOUBLE, logged_at TIMESTAMP){% else %}SELECT 1{% endif %}"

on-run-end:
  - "{{ log_dbt_run_results(results) }}"
```

Example `macros/log_dbt_run_results.sql` consuming the special **`results`** context variable available inside `on-run-end`:

```sql
-- macros/log_dbt_run_results.sql
{% macro log_dbt_run_results(results) %}
    {% if execute and target.name == 'prod' and results | length > 0 %}
        {% set insert_values = [] %}
        {% for res in results %}
            {% do insert_values.append(
                "('" ~ invocation_id ~ "', '" ~ res.node.unique_id ~ "', '" ~ res.status ~ "', " ~ (res.execution_time | default(0)) ~ ", CURRENT_TIMESTAMP())"
            ) %}
        {% endfor %}
        {% set sql %}
            INSERT INTO prod_ops.monitoring.dbt_run_audit
            VALUES {{ insert_values | join(', ') }}
        {% endset %}
        {% do run_query(sql) %}
    {% endif %}
{% endmacro %}
```

> [!Important]
> **`on-run-start` and `on-run-end` fire on `dbt compile` and `dbt docs generate` too**: Always guard write DDL or `INSERT` hooks with `{% if execute %}` and explicit `target.name` or `flags.WHICH` checks so a harmless local `dbt compile` never mutates production tables.

## 3. Operations (`dbt run-operation`)

An **operation** runs a standalone Jinja macro against Databricks **outside** the model DAG, with zero models compiled or materialized. It is ideal for scheduled maintenance and environment hygiene.

### Example: Dropping Expired PR CI Schemas

```sql
-- macros/drop_old_ci_schemas.sql
{% macro drop_old_ci_schemas(catalog_name='dev', prefix='ci_pr_', days_old=7) %}
    {% set find_sql %}
        SELECT schema_name
        FROM {{ catalog_name }}.information_schema.schemata
        WHERE schema_name LIKE '{{ prefix }}%'
          AND last_altered < CURRENT_TIMESTAMP() - INTERVAL {{ days_old }} DAYS
    {% endset %}

    {% if execute %}
        {% set expired = run_query(find_sql).columns[0].values() %}
        {% for s in expired %}
            {% set drop_sql = "DROP SCHEMA IF EXISTS " ~ catalog_name ~ "." ~ s ~ " CASCADE" %}
            {% do log("Dropping: " ~ drop_sql, info=True) %}
            {% do run_query(drop_sql) %}
        {% endfor %}
    {% endif %}
{% endmacro %}
```

Execute it manually or from a nightly GitHub Action / Databricks Lakeflow Job:

```bash
dbt run-operation drop_old_ci_schemas \
  --args '{"catalog_name": "dev", "prefix": "ci_pr_", "days_old": 7}' \
  --target ci
```

Notice how separating maintenance into `dbt run-operation` keeps nightly `dbt build` runs fast and focused strictly on transforming data.

## Common Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Using `post_hook: "GRANT SELECT..."` instead of `grants:` | Stale permissions linger when groups are removed | Switch to declarative `grants:` config |
| Forgetting `+` inside child `+grants: { +select: [...] }` | Child silently replaces and revokes parent's `select` groups | Use `+select:` to append, or list all groups explicitly |
| Running `OPTIMIZE` / `VACUUM` inside every model's `post_hook` | Slow builds and wasted Databricks DBUs | Use UC Predictive Optimization or scheduled `run-operation` |
| Unprotected `on-run-start` writes firing on `dbt compile` | Unexpected DDL/inserts during read-only CI checks | Check `flags.WHICH in ['run', 'build']` and `target.name == 'prod'` |
| Missing `log(..., info=True)` inside operation macros | Zero visible output explaining what changed | Log actions with `info=True` so CI logs remain auditable |

## Key Takeaways

- **Use the right mechanism for side effects**: Prefer declarative **`grants:`** for Unity Catalog permissions, **`pre_hook`/`post_hook`** for rare per-model SQL, **`on-run-start`/`on-run-end`** for run-wide auditing, and **`dbt run-operation`** for scheduled maintenance.
- **`grants:` handles revocation safely**: Remember that overriding `select:` replaces parent groups unless prefixed with `+select:`, and pair object grants with proper Unity Catalog schema-level `USE CATALOG` / `USE SCHEMA` privileges.
- **Hooks are additive and broad-reaching**: Model hooks append to project hooks, and run-level hooks execute even on `dbt compile` and `dbt docs generate`, so guard write logic with `{% if execute %}` and `flags.WHICH` / `target.name`.
- **Keep `OPTIMIZE` and cleanup out of hot paths**: Let Unity Catalog Predictive Optimization handle managed Delta maintenance, or run explicit housekeeping via `dbt run-operation`.

> [!Tip]
> **Guard production run-end macros with `flags.WHICH`**: Checking `{% if execute and flags.WHICH in ('build', 'run') and target.name == 'prod' %}` guarantees that audit inserts and DDL hooks execute only during real production builds, never during `dbt compile`, `dbt ls`, or `dbt docs generate`.
