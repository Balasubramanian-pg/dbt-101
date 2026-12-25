# ref() and the DAG

The `ref()` function is the single most important building block in dbt. Every time you write `{{ ref('model_name') }}` instead of a hardcoded Databricks table name, dbt does two jobs at once: it resolves the right Unity Catalog table for the active environment (`dev`, `ci`, `prod`), and it registers a dependency edge inside your project's **DAG** (*Directed Acyclic Graph*).

## What `ref()` Actually Does

Calling `ref()` replaces brittle hardcoded SQL paths with portable, graph-aware links:

```sql
-- Hardcoded (breaks dev/prod isolation and hides lineage)
SELECT order_id, amount_usd
FROM prod.silver.stg_orders

-- With ref() (environment-safe and tracked in the DAG)
SELECT order_id, amount_usd
FROM {{ ref('stg_orders') }}
```

Depending on how you invoke dbt, the exact same `{{ ref('stg_orders') }}` line compiles to different Unity Catalog relations:

| Invocation Context | Compiled Databricks Relation |
| :--- | :--- |
| `dbt run --target dev` (Alice's laptop) | `dev.analytics_alice_silver.stg_orders` |
| `dbt run --target prod` (Production job) | `prod.silver.stg_orders` |
| `dbt build --select state:modified+ --defer --state ./prod_artifacts` | `prod.silver.stg_orders` (if `stg_orders` was unchanged) |

### `ref()` vs `source()`

| Function | Points To | Built by dbt? | Example |
| :--- | :--- | :--- | :--- |
| `source()` | Raw external/bronze tables declared in `sources.yml` | No (read and optionally tested) | `{{ source('raw_stripe', 'charges') }}` |
| `ref()` | Models, seeds, or snapshots managed inside dbt | Yes | `{{ ref('stg_stripe__charges') }}` |

## Every Form of `ref()` Syntax

### 1. Standard Single-Argument `ref()`

Used for models, seeds, and snapshots inside your own project:

```sql
SELECT *
FROM {{ ref('stg_orders') }}
```

### 2. Two-Argument `ref()` (Packages and Cross-Project Mesh)

Disambiguates a model inside an installed package (from `packages.yml`) or an upstream project (in dbt Mesh / multi-project deployments):

```sql
-- Referencing a model from a package or upstream project
SELECT
    customer_id,
    region
FROM {{ ref('core_finance', 'dim_customers') }}
```

### 3. Versioned `ref()` (Breaking-Change Protection)

When a model defines multiple versions (for example, `v1` and `v2`) to avoid breaking downstream dashboards during a column change, pass `v=` explicitly:

```sql
-- Pin to version 2 (prevents unexpected upstream schema changes)
SELECT
    order_id,
    net_revenue_usd
FROM {{ ref('fct_orders', v=2) }}
```

Omitting `v=` automatically resolves to the model's configured `latest_version`.

### 4. `dbt.ref()` in Python Models

Databricks Python (`.py`) models integrate into the exact same DAG using `dbt.ref()`:

```python
def model(dbt, session):
    dbt.config(materialized="table")
    orders_df = dbt.ref("fct_orders")
    customers_df = dbt.ref("core_finance", "dim_customers", v=2)
    return orders_df.join(customers_df, on="customer_id", how="left")
```

## What the DAG Is

A **DAG** (*Directed Acyclic Graph*) is the execution map dbt constructs from all `source()` and `ref()` links across your project:

- **Directed**: Arrows flow strictly from upstream parents to downstream children.
- **Acyclic**: Loops are forbidden. If `model_a` references `model_b` and `model_b` references `model_a`, dbt fails immediately with a *circular dependency* error during parsing.
- **Graph**: A network of *nodes* (sources, seeds, models, snapshots, tests, exposures, metrics) connected by dependency *edges*.

```text
source('raw_app', 'orders')        source('raw_stripe', 'payments')
            |                                     |
            v                                     v
       stg_orders                           stg_payments        (wave 1: run in parallel)
            \                                   /
             v                                 v
                     int_orders_enriched                        (wave 2: waits for both)
                      /               \
                     v                 v
               fct_orders         dim_customers                 (wave 3: run in parallel)
                   |
                   v
           exposure: revenue_dashboard
```

### How the DAG Controls Execution on Databricks

1. **Topological ordering**: dbt sorts nodes so every upstream parent finishes before any downstream child starts.
2. **Parallel execution**: In the diagram above, `stg_orders` and `stg_payments` have no dependency on each other, so dbt submits both to your Databricks SQL Warehouse simultaneously (up to `threads` in `profiles.yml`). Once both finish, `int_orders_enriched` begins, followed by `fct_orders` and `dim_customers` running in parallel.
3. **Failure isolation (`dbt build`)**: If `int_orders_enriched` fails to build or fails a data test, dbt marks it failed and automatically skips `fct_orders` and `dim_customers` (unless a node overrides `on_error: continue`).
4. **Targeted execution**: Graph selectors (`+fct_orders`, `stg_orders+`, `1+int_orders_enriched+1`, `@int_orders_enriched`) walk this exact DAG to run only the slice you need.

## Hidden `ref()` Gotchas and Edge Cases

### 1. SQL Comments Do NOT Disable `ref()`

Jinja parses *before* Databricks ever sees SQL comments. Commenting out a `ref()` with `--` or `/* ... */` leaves a ghost edge in your DAG and forces dbt to wait on that model anyway:

```sql
-- BAD: Jinja STILL evaluates this and adds a DAG edge!
-- SELECT * FROM {{ ref('deprecated_orders') }}

-- GOOD: Jinja comment is stripped completely before parsing
{# SELECT * FROM {{ ref('deprecated_orders') }} #}
```

> [!Important]
> **Watch out for ghost dependencies in commented SQL**: Always use Jinja comments (`{# ... #}`) when temporarily commenting out `{{ ref() }}` or `{{ source() }}` calls. Standard SQL comments (`--`) still compile Jinja and create real DAG edges.

### 2. Dynamic `ref()` Calls Inside Macros

If a model constructs a model name dynamically at runtime (for example, inside a complex macro where the parser cannot statically see a literal string), dbt may miss the dependency. Add an explicit compile-time hint comment at the top of the file:

```sql
-- depends_on: {{ ref('stg_orders') }}
```

### 3. `{{ this }}` Is Not a `ref()`

Inside an incremental model, `{{ this }}` refers to the *current* model's existing target table in Databricks (`WHERE updated_at >= (SELECT MAX(updated_at) FROM {{ this }})`). It never creates a self-referencing cycle in the DAG.

### 4. Ephemeral Models Still Live in the DAG

Even though an `ephemeral` model creates zero tables or views in Databricks, it still appears as a node in the DAG and propagates dependencies seamlessly to downstream models (where dbt inlines its SQL as a CTE).

## Cross-Project `ref()` at Scale

Once a single project grows into hundreds or thousands of models owned by separate teams, organizations split into multiple dbt projects and connect them with two-argument `ref('upstream_project', 'model')`.

| Approach | Engine Support | Setup Requirement | Tradeoff |
| :--- | :--- | :--- | :--- |
| **Single project (monorepo)** | dbt v1 & v2 | Folder separation + tags/groups | Simplest; no cross-project wiring needed |
| **dbt Mesh (native)** | dbt v1 & v2 | `dependencies.yml` + **the dbt platform** (Enterprise+) | Managed discovery, contracts, RBAC, and unified lineage |
| **`dbt-loom` (community plugin)** | **dbt v1 only** | Reads upstream `manifest.json` (local, S3/ADLS/GCS, Databricks Volume) | Free on v1, but incompatible with dbt v2 (`get_nodes` hook blocked) |

## Inspecting the DAG and Lineage

You can explore your DAG directly from the CLI, artifacts, or VS Code:

```bash
# List all upstream parents of fct_orders
dbt ls --select +fct_orders

# List all downstream dependents impacted by changing stg_orders
dbt ls --select stg_orders+

# Export node metadata and dependency edges as JSON
dbt ls --select +fct_orders+ --output json
```

- **`target/manifest.json`**: Stores the complete DAG programmatically inside `parent_map` and `child_map` keys (used by CI/CD, Airflow/Cosmos, and lineage tools).
- **dbt docs**: In **dbt v1**, `dbt docs generate && dbt docs serve` renders the interactive model-level DAG. In **dbt v2**, **dbt docs v2** supports both lite and full modes, adding precise **column-level lineage** powered by SQL comprehension.
- **dbt VS Code extension (v2 LSP)**: Supports Ctrl/Cmd-clicking straight from `{{ ref('...') }}` into the target model file (**Go-to ref**), live hover schema previews, and inline column-level impact analysis.

## Common `ref()` and DAG Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Hardcoding `prod.silver.stg_orders` | Dev writes read prod; lineage breaks silently | Replace with `{{ ref('stg_orders') }}` |
| Circular references (`A -> B -> A`) | `Runtime Error: Found a cycle` during parse | Extract shared logic into an upstream intermediate model |
| Commenting out `ref()` with `--` | Unexpected parent edge or missing model error | Use Jinja comments `{# ... #}` |
| Wide fan-in/fan-out spaghetti | Tiny staging edit rebuilds the entire warehouse | Group by domain, use `state:modified+`, or split into Mesh |
| Using `dbt-loom` during v2 upgrade | Fails init (`get_nodes hook not supported`) | Stay on v1.12 or move to native dbt Mesh / monorepo |

## Key Takeaways

- **`ref()` does double duty**: It resolves environment-specific Unity Catalog table names (`dev` vs `prod` vs `--defer`) and automatically wires dependencies into the DAG.
- **One function covers multiple scopes**: Use `ref('model')` internally, `ref('pkg_or_project', 'model')` for packages and multi-project references, `ref('model', v=2)` for versioned contracts, and `dbt.ref()` inside Python models.
- **The DAG powers ordering, speed, and safety**: dbt runs independent branches concurrently across Databricks `threads`, prevents circular loops, and halts downstream models when upstream builds or tests fail under `dbt build`.
- **SQL comments still trigger Jinja**: Always wrap disabled `ref()` or `source()` calls inside `{# ... #}` comments so ghost edges do not sneak into your graph.
- **Inspect impact before editing**: Run `dbt ls --select model+` (or check column-level lineage in dbt v2 / VS Code) to see every downstream mart and exposure affected by a change.

> [!Tip]
> **Break DAG cycles cleanly**: Whenever two models seem to need each other, pull the shared source logic upward into a focused intermediate model (`int_*`) that both downstream models can `ref()` independently.
