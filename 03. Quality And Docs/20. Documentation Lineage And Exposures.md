# Documentation, Lineage, and Exposures

Great data models fail when nobody understands what a column means, which dashboards break if a field changes, or which table powers a critical executive report. dbt keeps **documentation**, **lineage**, and **exposures** right alongside your SQL inside Git so definitions evolve in the same pull request as the code itself.

## Writing Documentation in dbt

dbt combines short inline YAML descriptions with reusable Markdown **docs blocks** so you never duplicate long business definitions across models.

### 1. Inline YAML Descriptions

Add `description:` directly on models, columns, sources, seeds, and snapshots:

```yaml
# models/marts/finance/_finance__models.yml
version: 2

models:
  - name: fct_orders
    description: "One row per completed order with payment totals reconciled to Stripe."
    columns:
      - name: order_id
        description: "Primary unique identifier assigned by the application database."
      - name: net_revenue_usd
        description: "{{ doc('net_revenue_definition') }}"
```

### 2. Reusable Markdown Docs Blocks (`{% docs %}`)

For multi-line formulas, caveats, or definitions shared across ten models, create a `.md` file inside `models/` (for example, `models/marts/finance/_finance__docs.md`):

```markdown
{% docs net_revenue_definition %}
Net revenue in USD calculated after subtracting:
- Discounts applied at checkout
- Completed Stripe refunds

Excludes sales tax and shipping pass-through charges.
Matches Finance's monthly board reporting basis.
{% enddocs %}
```

Reference it anywhere in YAML using `'{{ doc("net_revenue_definition") }}'`. You can also customize your docs landing page by creating a docs block named `{% docs __overview__ %}`.

## Syncing Descriptions Straight to Databricks Unity Catalog (`persist_docs`)

Instead of forcing business users, analysts, and AI assistants (such as **Databricks Genie**) to open a separate dbt website, enable **`persist_docs`** so dbt writes your YAML descriptions directly into **Unity Catalog table and column comments**:

```yaml
# dbt_project.yml
models:
  my_databricks_project:
    +persist_docs:
      relation: true    # Writes model descriptions to table/view COMMENT
      columns: true     # Writes column descriptions to column COMMENTs
```

> [!Important]
> **Doc-only edits need a rerun to sync into Databricks**: Because `persist_docs` executes comment DDL during model runs, editing a YAML description updates dbt artifacts immediately but updates Databricks Explorer comments only when you run that model (`dbt run --select fct_orders`).

## Generating and Viewing Documentation and Lineage

dbt compiles your YAML, SQL, and warehouse column types into an interactive documentation site with searchable schemas and a visual DAG.

```bash
# 1. Build docs artifacts (queries Unity Catalog for target/catalog.json)
dbt docs generate

# Fast local build skipping the warehouse catalog query
dbt docs generate --empty-catalog

# 2. Launch the interactive local web UI (defaults to http://localhost:8080)
dbt docs serve --port 8080
```

### Artifacts Created by `dbt docs generate`

| File in `target/` | Contents |
| :--- | :--- |
| **`manifest.json`** | Complete DAG, model SQL, YAML descriptions, tests, configs, and exposures |
| **`catalog.json`** | Live Unity Catalog column names, data types, and table stats queried from Databricks |
| **`index.html`** | Standalone static web app displaying docs and lineage (hostable on S3/ADLS/internal web servers) |

### Model-Level vs Column-Level Lineage

- **Model-level lineage**: Generated automatically in both **dbt v1** and **dbt v2** from every `source()`, `ref()`, and `exposure` edge across the DAG.
- **Column-level lineage**: Computed natively ahead of time by **dbt v2 (Rust)** SQL comprehension and surfaced interactively inside **the dbt VS Code extension** and **dbt Catalog** (on the dbt platform). Tracing exactly which Gold dashboard column breaks when you rename a Bronze field takes seconds instead of manual grep searches.

### Self-Hosted Docs vs dbt Catalog (Platform)

| Feature | Self-Hosted (`dbt docs serve` / static S3) | dbt Catalog (the dbt platform) |
| :--- | :--- | :--- |
| **Hosting** | Static `target/` files served by your team | Always-on hosted SaaS portal |
| **Search & model-level DAG** | Included | Included + faster cross-project search |
| **Column-level lineage** | Local via dbt v2 VS Code extension / docs v2 | Built-in web UI across projects |
| **Live run health & query history** | Not built-in | Included (model query history supported on Databricks) |

## Exposures: Mapping Downstream Consumers

Your DAG normally stops at Gold marts (`fct_orders`, `dim_customers`). **Exposures** extend the DAG one step further to represent downstream assets *outside* dbt that depend on those models: BI dashboards, ML models, notebooks, reverse-ETL syncs, or AI/Genie apps.

### Declaring Exposures in YAML

Create a YAML file inside `models/marts/<domain>/_exposures.yml`:

```yaml
# models/marts/finance/_exposures.yml
version: 2

exposures:
  - name: executive_revenue_dashboard
    label: "Executive Revenue Dashboard (AI/BI)"
    type: dashboard          # dashboard | notebook | analysis | ml | application
    maturity: high           # high | medium | low
    url: https://dbc-1234abcd.cloud.databricks.com/dashboardsv3/01ef123456
    description: >
      Board-level KPI dashboard tracking daily net revenue, refund rates,
      and active paying customers. Refreshed every morning at 07:00 UTC.

    depends_on:
      - ref('fct_orders')
      - ref('dim_customers')

    owner:
      name: "Finance Analytics Team"
      email: finance-analytics@company.com

    config:
      tags: ["exec", "tier_1"]
```

### Supported Exposure `type` Values

- **`dashboard`**: Databricks AI/BI Dashboards, Power BI, Tableau, Looker, Mode.
- **`notebook`**: Databricks notebooks performing executive deep-dives or operational jobs.
- **`analysis`**: One-off analytical reports.
- **`ml`**: Machine learning training or inference pipelines reading Gold feature tables.
- **`application`**: Reverse-ETL syncs, customer-facing apps, or Databricks Genie / AI agent spaces.

### Power-User Workflows With Exposures

Because exposures are first-class DAG nodes, you can target them directly with `--select`:

```bash
# List every model, seed, and source feeding the Executive Revenue Dashboard
dbt ls --select +exposure:executive_revenue_dashboard

# Rebuild ONLY the exact upstream slice needed to refresh a Monday board deck
dbt build --select +exposure:executive_revenue_dashboard

# Check what exposures break before refactoring stg_stripe__payments
dbt ls --select stg_stripe__payments+ --resource-type exposure
```

```text
source('raw_stripe', 'payments')
        |
        v
stg_stripe__payments --> int_order_payments__pivoted --> fct_orders
                                                             |
                                                             v
                                       exposure: executive_revenue_dashboard
```

> [!Tip]
> **Treat `maturity: high` exposures as change alerts**: Before deprecating or renaming columns inside a staging or mart table, run `dbt ls --select <model>+ --resource-type exposure` to see the exact owners and URLs of dashboards that depend on it.

## Automating Documentation Quality

Documentation decays unless teams enforce minimum standards in pull requests:

- **Information Schema checks (dbt v1.12+)**: Write built-in SQL governance checks verifying that every Gold mart carries a non-empty description.
- **Metadata coverage packages**: Tools like `dbt-project-evaluator` flag undocumented marts, untested primary keys, and orphan models without downstream consumers.
- **Keep docs concise and human**: Explain *business meaning, grain, and caveats* (for example, "excludes VAT and cancelled orders") rather than repeating the column name ("`order_date` is the order date").

## Common Documentation Mistakes

| Mistake | Why It Hurts | Fix |
| :--- | :--- | :--- |
| Writing tautological descriptions (`order_id: The order ID`) | Adds noise with zero business context | Explain grain, source, units, and edge cases |
| Keeping definitions only in Notion or Confluence | Goes stale the moment SQL changes | Store descriptions in Git YAML + sync via `persist_docs` |
| Forgetting `persist_docs` on Databricks | Catalog Explorer and Genie miss dbt definitions | Enable `relation: true` and `columns: true` in `dbt_project.yml` |
| Ignoring exposures | Surprise broken dashboards after refactors | Register top Tier-1 dashboards, ML jobs, and Genie spaces |
| Running `dbt docs generate` without `--empty-catalog` in slow CI | Adds unnecessary Databricks metadata queries | Use `--empty-catalog` when only structural docs validation is needed |

## Key Takeaways

- **Docs live next to code**: Combine concise inline YAML `description:` fields with reusable Markdown `{% docs %}` blocks referenced via `'{{ doc("...") }}'`.
- **Sync to Unity Catalog with `persist_docs`**: Setting `relation: true` and `columns: true` pushes model and column descriptions straight into Databricks Explorer (and enriches AI tools like Databricks Genie).
- **Generate and inspect lineage locally or in dbt Catalog**: Run `dbt docs generate` and `dbt docs serve` for self-hosted docs; leverage **dbt v2** and the VS Code extension for native **column-level lineage**.
- **Exposures close the lineage loop**: Declare Tier-1 dashboards, ML pipelines, notebooks, and AI apps under `exposures:` so you can trace blast radius and selectively run `dbt build --select +exposure:<name>`.
- **Automate doc coverage**: Enforce descriptions on Gold marts in CI so documentation stays trustworthy as the project grows.

> [!Tip]
> **Document grain and caveats once, everywhere**: Put your highest-effort documentation on Gold mart tables and shared `{% docs %}` blocks, then let `persist_docs` push those exact definitions directly into Databricks Unity Catalog where analysts, engineers, and Genie search every day.
