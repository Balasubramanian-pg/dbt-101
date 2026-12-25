# Configs and Their Precedence

**Configs** tell dbt *how* to build, govern, tag, and optimize a resource (such as `materialized`, `schema`, `tags`, `meta`, `persist_docs`, or Databricks `liquid_clustered_by`). Because dbt lets you declare configs at multiple levels, understanding **precedence** (which setting wins) and **clobber vs merge** behavior (whether a value replaces or combines with a lower level) prevents subtle bugs in production pipelines.

## The Three Places You Configure Models

You can apply model configurations in three locations, plus built-in defaults as the final fallback:

1. **Inside the `.sql` (or `.py`) model file** using `{{ config(...) }}` (or `dbt.config(...)` in Python).
2. **Inside a YAML property file** (such as `_finance__models.yml`) under a model's `config:` block.
3. **Inside `dbt_project.yml`** under `models: <project_name>: <folder_path>:` using the `+` prefix.

### Complete Precedence Order (Highest to Lowest)

| Priority | Location | Scope | Example |
| :--- | :--- | :--- | :--- |
| **1 (Highest)** | `{{ config(...) }}` inside `.sql` / `.py` file | Single model | `{{ config(materialized='incremental') }}` |
| **2** | Property YAML file (`models:` > `config:`) | Single model | `config: { materialized: table }` |
| **3** | `dbt_project.yml` deepest matching subfolder | Subfolder (or single model) | `marts: finance: +materialized: table` |
| **4** | `dbt_project.yml` parent folder | Folder tree | `marts: +materialized: view` |
| **5** | `dbt_project.yml` project root | Entire project | `my_project: +file_format: delta` |
| **6 (Lowest)** | Built-in dbt default | Global fallback | `materialized: view` |

> [!Important]
> **More specific always wins**: A `{{ config() }}` block inside a model file overrides YAML, and YAML overrides `dbt_project.yml`. Within `dbt_project.yml`, deeper folder paths always override shallower ones.

## Live Walkthrough: Three Layers Competing on One Model

Suppose `fct_orders.sql` lives at `models/marts/finance/fct_orders.sql` and receives configs from all three layers at once:

**Layer A: `dbt_project.yml` (lowest of the three)**

```yaml
models:
  my_databricks_project:
    +file_format: delta
    +persist_docs:
      relation: true
      columns: true
    +tags: ["company_wide"]
    +meta:
      owner: "data_platform"
      tier: "standard"

    marts:
      +schema: gold
      +materialized: view
      +tags: ["marts"]
      finance:
        +materialized: table
```

**Layer B: `models/marts/finance/_finance__models.yml` (middle)**

```yaml
version: 2

models:
  - name: fct_orders
    description: "Completed orders fact table."
    config:
      materialized: table
      tags: ["finance"]
      meta:
        tier: "gold_critical"
      query_tags:
        domain: "finance"
```

**Layer C: `models/marts/finance/fct_orders.sql` (highest)**

```sql
{{ config(
    materialized='incremental',
    unique_key='order_id',
    liquid_clustered_by=['order_date'],
    tags=['hourly']
) }}

SELECT
    order_id,
    customer_id,
    order_date,
    amount_usd
FROM {{ ref('int_orders_enriched') }}
```

### Final Resolved Config for `fct_orders`

- **`materialized`**: `'incremental'` (model SQL beats YAML `table` and `dbt_project.yml` `table`/`view`).
- **`unique_key`**: `'order_id'` (set only in model SQL).
- **`liquid_clustered_by`**: `['order_date']` (set only in model SQL).
- **`schema`**: `'gold'` (inherited from `marts:` in `dbt_project.yml`).
- **`file_format`**: `'delta'` (inherited from project root in `dbt_project.yml`).
- **`persist_docs`**: `{ relation: true, columns: true }` (inherited from project root).
- **`tags`**: `['company_wide', 'marts', 'finance', 'hourly']` (**merged** across all three layers).
- **`meta`**: `{ owner: 'data_platform', tier: 'gold_critical' }` (**dictionary merged**; `tier` overridden by YAML, `owner` inherited).
- **`query_tags`**: merged across model level, `profiles.yml` connection level, and dbt defaults.

## Override (Clobber) vs Merge (Additive) Configs

Not every config behaves the same when set at multiple levels. Scalar settings *replace* (clobber) lower values, while certain lists and dictionaries *combine* (merge).

| Config Category | Example Keys | Behavior Across Levels |
| :--- | :--- | :--- |
| **Scalar / structural overrides** | `materialized`, `schema`, `alias`, `database`, `file_format`, `unique_key`, `incremental_strategy`, `on_schema_change`, `liquid_clustered_by`, `static_analysis` | **Replaces** lower-precedence value completely |
| **List appends** | `tags`, `pre_hook`, `post_hook` | **Combines** unique items from project, YAML, and model layers |
| **Dictionary merges** | `meta`, `query_tags`, `persist_docs`, `grants`, `tblproperties` | **Merges** keys; higher-precedence value wins on matching keys |

### Special Case: `query_tags` Precedence on Databricks

`dbt-databricks` merges `query_tags` across three specific sources (highest to lowest):

1. **Model-level tags** (from `config()` or model YAML `config:`)
2. **Connection-level tags** (from `profiles.yml`)
3. **Default dbt tags** (automatically added by dbt-databricks)

If the same key appears at two levels, the higher-precedence value wins.

## Essential General vs Databricks Config Reference

| Scope | Key | Purpose |
| :--- | :--- | :--- |
| **General** | `materialized` | `view`, `table`, `incremental`, `ephemeral`, `materialized_view`, `streaming_table` |
| **General** | `schema` / `alias` | Customize Unity Catalog schema or table name |
| **General** | `enabled` | Conditionally include or exclude a model from the DAG |
| **General** | `tags` | Group nodes for `--select tag:name` orchestration |
| **General** | `meta` | Attach custom ownership, SLA, or PII metadata |
| **General** | `persist_docs` | Sync YAML descriptions into Unity Catalog comments |
| **General** | `contract` | Enforce exact column names and data types at build time |
| **General** | `grants` | Apply Unity Catalog `SELECT` / privilege grants after build |
| **Databricks** | `file_format` | `delta` (default) or `iceberg` |
| **Databricks** | `liquid_clustered_by` | Emit `CLUSTER BY (...)` for Delta and managed Iceberg tables |
| **Databricks** | `tblproperties` | Set Delta/Iceberg properties (note `delta.` vs `iceberg.` prefix) |
| **Databricks** | `query_tags` | Stamp SQL queries for DBU cost attribution |
| **Databricks** | `databricks_tags` | Apply Unity Catalog governance tags on relations/columns |
| **Databricks** | `on_schema_change` | Handle new/removed columns on incremental models |
| **Databricks** | `merge_update_columns` / `skip_matched_step` | Fine-tune Delta `MERGE INTO` behavior |

## Dynamic Configs with Jinja

Inside `{{ config(...) }}` or YAML strings, Jinja lets you vary configs by environment, variable, or runtime flag:

```sql
{{ config(
    materialized='incremental' if target.name == 'prod' else 'view',
    schema='gold' if target.name == 'prod' else target.schema,
    tags=['finance', 'daily']
) }}

SELECT
    order_id,
    customer_id,
    amount_usd
FROM {{ ref('int_orders_enriched') }}
```

In **dbt v1.10+ and v2**, `meta` and `tags` inside YAML property files must live under `config:` rather than as top-level keys on a model or column:

```yaml
# Correct for dbt v1.10+ and v2
models:
  - name: fct_orders
    config:
      meta:
        owner: "finance_analytics"
      tags: ["gold"]
    columns:
      - name: order_id
        config:
          meta:
            is_primary_key: true
```

## How to Inspect the Final Resolved Config

Whenever you are unsure which layer won, ask dbt directly instead of guessing:

```bash
# Print full resolved config JSON for one model
dbt ls --select fct_orders --output json --output-keys name config tags meta

# Or inspect the model's exact config inside target/manifest.json
python -c "import json; m=json.load(open('target/manifest.json')); print(json.dumps(m['nodes']['model.my_databricks_project.fct_orders']['config'], indent=2))"
```

## Common Config Pitfalls

| Pitfall | What Happens | Fix |
| :--- | :--- | :--- |
| Putting `meta:` or `tags:` outside `config:` in YAML | Deprecation warning in v1.10+, parse failure in v2 | Nest `meta:` and `tags:` under `config:` |
| Forgetting `+` inside `dbt_project.yml` | Treated as a subfolder name or rejected at parse time | Prefix every config property with `+` |
| Setting `meta` and expecting CI rebuilds | `state:modified` ignores metadata-only changes (`meta`, `tags`) | Trigger manually when you need metadata synced to Databricks |
| Mixing `delta.` and `iceberg.` `tblproperties` | Property ignored or DDL fails for wrong table format | Match prefix to `file_format` (`delta.*` vs `iceberg.*`) |
| Repeating `materialized='table'` in 100 SQL files | Hard to refactor defaults globally later | Put layer defaults in `dbt_project.yml`; override only exceptions |

## Key Takeaways

- **Precedence flows from specific to general**: Model `{{ config() }}` beats YAML `config:`, which beats nested `dbt_project.yml` folders, which beat project-root defaults.
- **Know clobber vs merge**: Scalars (`materialized`, `schema`, `file_format`, `unique_key`) override; lists (`tags`, hooks) append; dictionaries (`meta`, `query_tags`, `grants`, `tblproperties`) merge by key.
- **Nest YAML configs properly for v1.10+ / v2**: Place `meta`, `tags`, `freshness`, and `loaded_at_field` inside a `config:` block in YAML property files.
- **Databricks `query_tags` merge cleanly**: Model tags override `profiles.yml` connection tags, which override automatic dbt defaults.
- **Verify rather than guess**: Use `dbt ls --output json` or inspect `target/manifest.json` whenever multiple config layers interact.

> [!Tip]
> **Adopt one team convention for config placement**: Put structural layer defaults (`materialized`, `schema`, `file_format`, `persist_docs`) in `dbt_project.yml`, governance/ownership metadata (`meta`, `tags`, `description`) in YAML `config:` blocks, and execution exceptions (`unique_key`, `incremental_strategy`, `liquid_clustered_by`) at the top of the `.sql` model file.
