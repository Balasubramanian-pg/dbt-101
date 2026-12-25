# Custom Schemas, Aliases, and Unity Catalog Mapping

Every dbt model ultimately lands as a three-part Unity Catalog identifier in Databricks: **`<catalog>.<schema>.<table>`**. dbt controls each of those three segments through a dedicated config key and a matching Jinja macro: **`database`** (Unity Catalog catalog), **`schema`** (Unity Catalog schema), and **`alias`** (table or view name).

## How dbt Maps to Unity Catalog's Three-Level Namespace

Because dbt originated on traditional data warehouses, it uses the word `database` for the top-level container that Databricks calls a **catalog**:

| Unity Catalog Level | dbt Config Key | Controlling Macro | Default When Omitted |
| :--- | :--- | :--- | :--- |
| **Catalog** (level 1) | `database` | `generate_database_name` | `target.catalog` (from `profiles.yml`) |
| **Schema** (level 2) | `schema` | `generate_schema_name` | `target.schema` (from `profiles.yml`) |
| **Table / View** (level 3) | `alias` | `generate_alias_name` | Model filename (or versioned name) |

When you set `database`, `schema`, or `alias` in `dbt_project.yml`, YAML, or `{{ config() }}`, dbt passes your value into the corresponding `generate_*_name` macro to compute the final Unity Catalog location.

```text
Unity Catalog:   prod_gold  .  finance  .  orders
                 ^^^^^^^^^     ^^^^^^^     ^^^^^^
dbt config:      database      schema      alias
dbt macro:       generate_     generate_   generate_
                 database_name schema_name alias_name
```

## Custom Schemas and the Default Concatenation Behavior

A frequent surprise for new dbt users is that setting `+schema: gold` in `dbt_project.yml` does **not** create `prod.gold.<model>`. By default, dbt concatenates your profile's default schema with your custom schema using an underscore:

```text
Default schema output = <target.schema>_<custom_schema>
```

| `profiles.yml` `schema` | `+schema` Config | Default Output (No Override) |
| :--- | :--- | :--- |
| `core` | *(none)* | `prod.core.fct_orders` |
| `core` | `gold` | `prod.core_gold.fct_orders` |
| `analytics_alice` | `gold` | `dev.analytics_alice_gold.fct_orders` |

Why did dbt design it this way? So two developers (`analytics_alice` and `analytics_bob`) running `+schema: gold` on a shared catalog do not overwrite each other's tables. In production, however, teams almost always want clean names like `prod.gold.fct_orders`.

### Overriding `generate_schema_name` for Clean Prod + Isolated Dev

Create `macros/generate_schema_name.sql` in your project. dbt automatically detects a macro with this exact name and uses it instead of the built-in default:

```sql
-- macros/generate_schema_name.sql
{% macro generate_schema_name(custom_schema_name, node) -%}
    {%- set default_schema = target.schema -%}

    {%- if custom_schema_name is none -%}
        {{ default_schema }}
    {%- elif target.name == 'prod' -%}
        {{ custom_schema_name | trim }}
    {%- else -%}
        {{ default_schema }}_{{ custom_schema_name | trim }}
    {%- endif -%}
{%- endmacro %}
```

Result across three environments (assuming `profiles.yml` sets `schema: core` in `prod`, `schema: ci_pr_142` in `ci`, and `schema: analytics_alice` in `dev`):

| Target (`target.name`) | `custom_schema_name` | Final Unity Catalog Schema |
| :--- | :--- | :--- |
| `dev` | `gold` | `dev.analytics_alice_gold` |
| `ci` | `gold` | `dev.ci_pr_142_gold` |
| `prod` | `gold` | `prod.gold` |
| `prod` | *(none)* | `prod.core` |

*(Alternative: dbt also ships a built-in macro named `dbt.generate_schema_name_for_env`, which you can call inside your own `generate_schema_name` if you want standard `prod` pass-through behavior.)*

> [!Important]
> **Always apply `| trim` inside naming macros**: Stray spaces or newlines inside Jinja macros produce invalid Unity Catalog identifiers or failed `CREATE TABLE` DDL.

## Custom Catalogs (`database`) in Multi-Catalog Unity Catalog Architectures

Many Databricks teams split Bronze, Silver, and Gold into **separate Unity Catalog catalogs** (for example, `prod_bronze`, `prod_silver`, `prod_gold`) for tighter cloud storage isolation and access governance.

To map dbt layers across multiple catalogs safely, combine `+database:` in `dbt_project.yml` with a custom `macros/generate_database_name.sql`:

```sql
-- macros/generate_database_name.sql
{% macro generate_database_name(custom_database_name=none, node=none) -%}
    {%- set default_database = target.catalog -%}

    {%- if custom_database_name is none -%}
        {{ default_database }}
    {%- elif target.name == 'prod' -%}
        {{ custom_database_name | trim }}
    {%- else -%}
        {# Keep ALL dev and ci models inside target.catalog (e.g., dev) #}
        {{ default_database }}
    {%- endif -%}
{%- endmacro %}
```

Look how cleanly that protects production: even if `dbt_project.yml` specifies `+database: prod_gold` for `marts/`, developers running `--target dev` write strictly into `dev.analytics_alice_gold.<model>`, never touching `prod_gold`.

```yaml
# dbt_project.yml
models:
  my_databricks_project:
    staging:
      +database: prod_silver
      +schema: stripe
      +materialized: view

    marts:
      +database: prod_gold
      +schema: finance
      +materialized: table
```

| Environment | `staging/stripe/stg_stripe__payments.sql` | `marts/finance/fct_orders.sql` |
| :--- | :--- | :--- |
| **`dev` (Alice)** | `dev.analytics_alice_stripe.stg_stripe__payments` | `dev.analytics_alice_finance.fct_orders` |
| **`prod`** | `prod_silver.stripe.stg_stripe__payments` | `prod_gold.finance.fct_orders` |

## Aliases: Decoupling dbt Model Names from Table Names

By default, a model's Unity Catalog table name matches its `.sql` filename. Because dbt requires every model name inside a project to be globally unique, teams often add prefixes like `stg_stripe__payments.sql` or `fct_finance_orders.sql`.

If you want cleaner table names for BI users *without* sacrificing unique dbt model names, set `alias`:

```sql
-- models/staging/stripe/stg_stripe__payments.sql
{{ config(alias='payments') }}

SELECT
    payment_id,
    order_id,
    amount_usd
FROM {{ source('raw_stripe', 'payments') }}
```

- **Inside dbt**: Downstream models still reference `{{ ref('stg_stripe__payments') }}` (the **model name**, never the alias).
- **Inside Databricks**: Unity Catalog creates `prod_silver.stripe.payments` (the **alias**).

### Overriding `generate_alias_name` Globally

If you prefer automatic prefix stripping across an entire folder (for example, turning `stg_stripe__payments` into `payments` inside schema `stripe`), override `macros/generate_alias_name.sql`:

```sql
-- macros/generate_alias_name.sql
{% macro generate_alias_name(custom_alias_name=none, node=none) -%}
    {%- if custom_alias_name -%}
        {{ custom_alias_name | trim }}
    {%- elif node.version -%}
        {{ return(node.name ~ "_v" ~ (node.version | replace(".", "_"))) }}
    {%- else -%}
        {{ node.name }}
    {%- endif -%}
{%- endmacro %}
```

Notice the `node.version` branch: preserve version suffixes when overriding `generate_alias_name` so `fct_orders` v1 and v2 do not collide on the same physical table name.

> [!Tip]
> **Watch out for alias collisions**: Two models can share the same `alias` (like `orders`) *only* if they land in **different** Unity Catalog `catalog.schema` pairs (for example, `prod_silver.stripe.orders` and `prod_silver.shopify.orders`). If both resolve to the same schema, dbt fails with a duplicate relation collision error.

## Using `catalogs.yml` for Iceberg and Unity Catalog Integrations

Modern dbt (v1.10+ and v2) also supports an optional **`catalogs.yml`** file at the project root for external/open-table catalog integrations such as Unity Catalog managed **Apache Iceberg** tables (`table_format: iceberg`, `catalog_type: unity`).

```yaml
# catalogs.yml (optional, for Unity Catalog Iceberg integrations)
catalogs:
  - name: unity_iceberg_catalog
    active_write_integration: uc_iceberg_write
    write_integrations:
      - name: uc_iceberg_write
        catalog_type: unity
        table_format: iceberg
        external_volume: my_uc_external_volume
```

Models opt in using `catalog_name: unity_iceberg_catalog` in `dbt_project.yml` or `{{ config() }}`. For standard Delta Lake Unity Catalog models, `catalogs.yml` is optional; `profiles.yml` + `database` / `schema` handle everything natively.

## Governance Benefits of Clean Schema Design

Grouping tables intentionally into separate Unity Catalog catalogs and schemas makes access control dramatically simpler:

- **Bronze (`prod_bronze`)**: Read-only for dbt Service Principals; write access restricted to ingestion pipelines.
- **Silver (`prod_silver`)**: Internal staging and intermediate schemas; inaccessible to BI users.
- **Gold (`prod_gold.finance`, `prod_gold.marketing`)**: Read access granted by domain schema (`GRANT SELECT ON SCHEMA prod_gold.finance TO GROUP finance_analysts`).
- **Development (`dev`)**: One isolated schema per developer and one ephemeral schema per CI pull request (cleaned up automatically when PRs close).

Databricks Unity Catalog lowercases unquoted identifiers by default. Stick to lowercase `snake_case` across catalogs, schemas, and aliases to avoid case-sensitivity surprises with BI tools and quoting macros.

## Troubleshooting Common Mapping Errors

| Issue / Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| Tables created as `prod.core_gold.fct_orders` | Default `generate_schema_name` concatenation | Add `macros/generate_schema_name.sql` override |
| Dev run fails writing to `prod_gold` | `+database: prod_gold` set without `generate_database_name` guard | Override `generate_database_name` to pin non-prod to `target.catalog` |
| `ref('payments')` not found | Downstream model referenced the `alias` instead of the filename | Always pass the model filename (`ref('stg_stripe__payments')`) |
| `Two models compile to the same identifier` | Two aliased models share the same `catalog.schema` + `alias` | Put them in distinct schemas or make aliases unique |
| `PERMISSION_DENIED` creating custom schema | Service principal lacks `CREATE SCHEMA` on target catalog | Pre-create schemas or grant `CREATE SCHEMA` on `target.catalog` |
| `v1` and `v2` versioned models overwrite each other | Custom `generate_alias_name` omitted `node.version` | Keep the `elif node.version` branch in your macro |

## Key Takeaways

- **Three keys control Unity Catalog coordinates**: `database` maps to **catalog**, `schema` maps to **schema**, and `alias` maps to **table/view name**.
- **Override `generate_schema_name` and `generate_database_name` early**: Keep `prod` namespaces clean (`prod_gold.finance.fct_orders`) while guaranteeing `dev` and `ci` stay isolated inside `target.catalog` with prefixed personal/PR schemas.
- **Aliases decouple SQL names from BI names**: Use `alias` to publish clean physical table names without breaking dbt's global model-name uniqueness rule, and always `ref()` the **model name**, never the alias.
- **Mind schema and version collisions**: Preserve `node.version` inside custom alias macros and ensure models sharing an alias land in separate schemas.
- **Design schemas for Unity Catalog RBAC**: Domain-separated Gold schemas make `GRANT SELECT` cleaner and keep Silver staging tables hidden from BI consumers.

> [!Tip]
> **Preview exact target coordinates before running DDL**: Execute `dbt ls --select +fct_orders --output json --output-keys name relation_name` to verify the exact `catalog.schema.table` string dbt will create in Databricks for both `--target dev` and `--target prod`.
