# Semantic Layer and Metrics

Every data team eventually faces the same meeting: Finance, Sales, and Product show three different numbers for "monthly revenue" because each dashboard re-implemented `SUM`, refunds, and date filtering slightly differently. A **semantic layer** solves this by moving metric definitions **out of BI tools** and into Git-versioned YAML next to your Gold models—so every dashboard, spreadsheet, notebook, and AI agent asks for the metric by name and gets the exact same SQL computation.

On Databricks in late 2026, two complementary semantic technologies matter: the **dbt Semantic Layer (powered by MetricFlow)** and **Databricks Unity Catalog Metric Views**.

## 1. The dbt Semantic Layer and MetricFlow

The **dbt Semantic Layer** separates definition from execution and serving:

- **MetricFlow (Apache 2.0, open source since October 2025)**: The SQL compiler engine that reads your semantic models and metric YAML, resolves joins across entities automatically, and generates dialect-accurate warehouse SQL. You can define metrics and run `mf query` locally for **free**.
- **the dbt platform serving layer (paid)**: Exposes governed metrics over **JDBC/ADBC, GraphQL, and a Python SDK**, with caching, BI integrations, exports, and **`dbt MCP`** support for AI agents (requires Starter, Enterprise, or Enterprise+ plans, metered by queried metrics).
- **Open standard interoperability**: dbt Labs co-founded **Apache Ossie** (formerly OSI) alongside Snowflake, Salesforce, and others to standardize portable semantic definitions.

### Modern MetricFlow YAML Spec (dbt v1.12+ and v2)

Most older blog posts show the legacy spec with top-level `semantic_models:` and `measures:` blocks. The current YAML specification (supported in **dbt v1.12+**, **dbt v2**, and **the dbt platform Latest**) simplifies authoring considerably:

- **`semantic_model`** nests directly inside `models:` rather than as a separate top-level block.
- **`entities`** (join keys like `order_id`, `customer_id`) and **`dimensions`** (attributes to slice/filter like `region`, `order_date`) live directly under `columns:`.
- **`agg_time_dimension`** sits at the model level (overridable per metric), and granularity sits on the column itself.
- **`simple` metrics replace `measures:`**.

```yaml
# models/marts/finance/_finance__models.yml (modern v1.12+ / v2 spec)
version: 2

models:
  - name: fct_orders
    description: "One row per completed order."
    semantic_model:
      enabled: true
    agg_time_dimension: order_date

    columns:
      - name: order_id
        entity:
          type: primary
      - name: customer_id
        entity:
          type: foreign
      - name: order_date
        granularity: day
        dimension:
          type: time
      - name: region
        dimension:
          type: categorical
      - name: net_revenue_usd
        # Replaces legacy measures:
        metric:
          name: net_revenue
          type: simple
          agg: sum
          description: "Total net revenue in USD after discounts and refunds."

# Composite metrics built from other metrics sit under top-level metrics:
metrics:
  - name: revenue_per_order
    description: "Average net revenue per order."
    type: ratio
    type_params:
      numerator: net_revenue
      denominator: order_count
```

### The Five Metric Types

| Metric Type | What It Computes | Example |
| :--- | :--- | :--- |
| **`simple`** | Directly aggregates one column expression (replaces `measures:`) | `SUM(net_revenue_usd)` |
| **`ratio`** | Divides one metric by another (with optional filters) | `net_revenue / order_count` |
| **`cumulative`** | Aggregates another metric over a rolling window or all time | 30-day trailing revenue |
| **`derived`** | Combines multiple metrics using arbitrary math expressions | `(revenue - cost) / revenue` |
| **`conversion`** | Measures entities moving from base event to conversion event | 7-day signup-to-purchase rate |

### Querying Metrics Locally With MetricFlow

```bash
# Query governed metrics locally for free via the open-source MetricFlow CLI
mf query --metrics net_revenue,order_count --group-by region,metric_time__month
```

> [!Important]
> **Watch out for outdated `measures:` tutorials**: If an example you copy shows top-level `semantic_models:`, `measures:`, or `time_granularity:`, it targets the legacy spec. Use model-nested `semantic_model:`, column-level `entity:`/`dimension:`, and `type: simple` metrics on **dbt v1.12+** and **dbt v2**.

## 2. Databricks Unity Catalog Metric Views (Native Lakehouse Option)

Generally available since **April 2, 2026** (requiring Unity Catalog and **DBR 16.4+**), **Unity Catalog Metric Views** embed governed YAML metric definitions directly inside Databricks as first-class Unity Catalog objects. They are open-sourced toward Apache Spark and supported directly inside `dbt-databricks` via the **`metric_view`** materialization.

### Defining and Querying a Metric View

Metric views separate dimensions from measures using YAML wrapped inside `CREATE OR REPLACE VIEW ... WITH METRICS LANGUAGE YAML`:

```sql
CREATE OR REPLACE VIEW prod.gold.orders_metrics
WITH METRICS LANGUAGE YAML AS $$
version: 1.1
comment: "Governed orders and revenue KPIs"
source: prod.gold.fct_orders
dimensions:
  - name: order_month
    expr: DATE_TRUNC('MONTH', order_date)
  - name: region
    expr: region
measures:
  - name: net_revenue
    expr: SUM(net_revenue_usd)
  - name: distinct_customers
    expr: COUNT(DISTINCT customer_id)
$$
```

Any SQL tool, Databricks AI/BI Dashboard, **Genie Agent**, Power BI, Tableau, or Sigma queries measures dynamically using the **`MEASURE()`** function—allowing `COUNT(DISTINCT)` or ratios (`revenue / distinct_customers`) to calculate accurately at *any* chosen grouping grain:

```sql
SELECT
    order_month,
    region,
    MEASURE(net_revenue) AS net_revenue,
    MEASURE(distinct_customers) AS distinct_customers
FROM prod.gold.orders_metrics
GROUP BY ALL;
```

### Materialization Acceleration and Security Restriction

Databricks lets you attach **materialization** schedules to metric views (backed by Lakeflow pipelines) so queries rewrite automatically against pre-computed rollups for speed and lower cost.

> [!Important]
> **Row filters, column masks, and ABAC block metric view materialization**: A Unity Catalog metric view can run normally on policy-protected tables, yet **enabling materialization fails** if the metric view or any upstream source applies row-level security (row filters), column masking, or ABAC policies.

## dbt Semantic Layer vs Databricks Unity Catalog Metric Views

| Dimension | dbt Semantic Layer (MetricFlow) | Databricks Unity Catalog Metric Views |
| :--- | :--- | :--- |
| **Where definitions live** | Git YAML alongside dbt models (`semantic_model:`) | Unity Catalog view object (manageable via dbt `metric_view`!) |
| **Multi-warehouse portability** | **High** (Databricks, Snowflake, BigQuery, Redshift, Postgres, Trino) | **Databricks / Unity Catalog only** |
| **Engine / Query access** | MetricFlow (`mf query` free; JDBC/ADBC/GraphQL/SDK on paid dbt platform) | Native SQL `MEASURE()` in SQL Editor, AI/BI, Genie, Power BI, Tableau |
| **Open-source status** | MetricFlow is Apache 2.0 | Open-sourcing into Apache Spark |
| **Access control / RLS** | Delegated to warehouse credentials & connected BI tools | Native Unity Catalog permissions (caveat on materialization with RLS/masks!) |
| **AI Agent integration** | **`dbt MCP`** server (Claude, ChatGPT, Cursor, etc.) | **Databricks Genie** native reading |

## Semantic Layers and AI Agents

Unconstrained text-to-SQL AI agents frequently guess join paths or invent revenue formulas differently across chats. A semantic layer hands the agent a **curated, deterministic menu of governed metrics**:

- In dbt Labs' 2026 benchmark, querying the Semantic Layer via **`dbt MCP`** reached **98 to 100% accuracy on modeled questions** and refused unmodeled questions rather than hallucinating.
- **Coverage boundary**: A semantic layer answers only metrics someone explicitly modeled. Most teams combine governed semantic metrics (for official KPIs like ARR, churn, and net revenue) with documented, contract-enforced Gold marts (for exploratory ad-hoc questions).

> [!Tip]
> **Start with your top 10 contentious KPIs, not 200 metrics**: Model the handful of metrics that executives argue about most (net revenue, active customers, conversion rate, gross margin). Keep the semantic layer sitting directly on top of clean, tested Gold marts (`fct_*`, `dim_*`)—never build a semantic layer over messy un-deduplicated staging tables.

## Key Takeaways

- **Define metrics once, serve everywhere**: Semantic layers move KPI math out of BI tools into Git-versioned YAML so dashboards, notebooks, spreadsheets, and AI agents agree on every number.
- **Know MetricFlow's modern YAML spec**: **MetricFlow** is Apache 2.0 (free locally with `mf query`), while serving APIs require a paid dbt platform plan. On **dbt v1.12+ and v2**, nest `semantic_model:` inside `models:`, put `entity:`/`dimension:` under `columns:`, and use `type: simple` metrics instead of legacy `measures:`.
- **Know Databricks' native option**: **Unity Catalog Metric Views** (GA April 2026, DBR 16.4+) define YAML metrics natively inside Unity Catalog, query via `MEASURE()`, integrate directly with Genie and AI/BI Dashboards, and can be managed in dbt via `metric_view`.
- **Watch the materialization restriction on UC Metric Views**: Pre-computed materialization fails when the metric view or its upstream sources use row filters, column masking, or ABAC policies.
- **Pick based on warehouse scope**: Choose **dbt Semantic Layer / MetricFlow** for multi-warehouse portability and **`dbt MCP`** API serving; choose **UC Metric Views** for zero-extra-SaaS Databricks-native governance and Genie integration.

> [!Tip]
> **Remember semantic layers cannot fix wrong upstream grain**: Both MetricFlow and Unity Catalog Metric Views trust the entities and measures you declare. Always back underlying Gold marts with primary-key `unique` + `not_null` tests, enforced contracts, and reconciliation checks before exposing metrics to executives or AI agents.
