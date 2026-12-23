# Python Models on Databricks (PySpark)

dbt is SQL-first, yet some transformations (statistical modeling, ML inference, NLP, complex iterative scoring, or specialized Python libraries) are painful or impossible to express cleanly in SQL. **dbt Python models** (`.py` files inside `models/`) execute **PySpark** remotely on Databricks compute while staying fully wired into your dbt DAG, Unity Catalog lineage, `data_tests:`, and documentation. Python models on Databricks are supported in **both dbt v1 and dbt v2**.

## When to Use Python Models (and When to Stay in SQL)

Keep SQL as your default inside dbt; reach for `.py` models only when Python pays for its extra startup latency, compute cost, and maintenance overhead.

| Use SQL Models (Default) | Use Python Models (PySpark) |
| :--- | :--- |
| Joins, aggregations, pivots, `CASE` logic | ML scoring / batch inference (`scikit-learn`, `statsmodels`, `mlflow`) |
| Deduplication (`QUALIFY ROW_NUMBER()`) | Custom text parsing, fuzzy matching, or NLP |
| Fast transforms on Photon SQL Warehouses | Complex iterative loops or recursive math |
| Tight latency and lowest DBU cost | Reusing an existing Python data science library inside the DAG |

> [!Important]
> **Python models run on Databricks, NOT locally**: Just like SQL models, all Python code executes remotely on Databricks compute against data already stored in Unity Catalog. Do not use dbt Python models to pull external SaaS APIs into the lakehouse; handle ingestion upstream with Fivetran, Auto Loader, or Lakeflow Connect.

## Anatomy of a dbt Python Model on Databricks

Every `.py` model defines a function named **`model(dbt, session)`** accepting two objects injected by dbt:

- **`dbt`**: Provides `dbt.config(...)`, `dbt.ref(...)`, `dbt.source(...)`, `dbt.this`, and `dbt.is_incremental` (note: a **boolean attribute**, not a function call).
- **`session`**: The active Databricks **`SparkSession`**.

Your function **must return a DataFrame** (PySpark DataFrame or pandas DataFrame). dbt writes that returned DataFrame into Unity Catalog according to the configured materialization (`table` or `incremental`).

```python
# models/marts/ml/fct_customer_rfm_scores.py
from pyspark.sql import functions as F
from pyspark.sql.window import Window


def model(dbt, session):
    dbt.config(
        materialized="incremental",
        incremental_strategy="merge",
        unique_key="customer_id",
        submission_method="serverless_cluster",
        liquid_clustered_by=["rfm_segment"],
        on_schema_change="append_new_columns",
        packages=["numpy"],   # Extra PyPI libs when needed (or serverless env config)
    )

    orders_df = dbt.ref("fct_orders")

    if dbt.is_incremental:
        max_date = (
            session.table(f"{dbt.this}")
            .agg(F.max("last_order_date").alias("max_dt"))
            .collect()[0]["max_dt"]
        )
        orders_df = orders_df.filter(F.col("order_date") >= max_date)

    # Aggregate RFM metrics per customer
    rfm = orders_df.groupBy("customer_id").agg(
        F.max("order_date").alias("last_order_date"),
        F.count("order_id").alias("order_frequency"),
        F.sum("order_amount_usd").alias("monetary_value_usd"),
    )

    # Score monetary value into quartiles using Spark window functions
    w = Window.orderBy(F.col("monetary_value_usd").desc())
    scored = rfm.withColumn("monetary_quartile", F.ntile(4).over(w)).withColumn(
        "rfm_segment",
        F.when(F.col("monetary_quartile") == 1, F.lit("high_value"))
        .when(F.col("monetary_quartile") == 2, F.lit("mid_value"))
        .otherwise(F.lit("standard")),
    )

    return scored
```

## Pairing Python Models With YAML Docs and SQL Tests

Even though transformation logic is written in Python, documentation, governance tags, and **SQL data tests** attach identically inside YAML:

```yaml
# models/marts/ml/_ml__models.yml
version: 2

models:
  - name: fct_customer_rfm_scores
    description: "Customer RFM scoring produced by PySpark."
    config:
      tags: ["python", "ml"]
    columns:
      - name: customer_id
        data_tests:
          - unique
          - not_null
      - name: rfm_segment
        data_tests:
          - accepted_values:
              arguments:
                values: ["high_value", "mid_value", "standard"]
```

*(Note: dbt unit tests (`unit_tests:`) apply to SQL models only; validate Python logic with standard Python unit tests via `pytest` plus downstream dbt `data_tests:`.)*

## Compute Submission Methods on Databricks

SQL Warehouses do **not** run general PySpark code. `dbt-databricks` lets you keep all SQL models on a fast Serverless SQL Warehouse (via `profiles.yml`) while routing `.py` models to Spark compute via **`submission_method`**:

| `submission_method` | Compute Used | Startup Speed | Best Use Case |
| :--- | :--- | :--- | :--- |
| **`serverless_cluster`** | Databricks **Serverless Compute** | Fast (seconds) | Recommended default when available; supports serverless environments (`environment_key` / `environment_dependencies`) |
| **`all_purpose_cluster`** | Existing interactive cluster (`http_path` or `cluster_id`) | Instant if warm | Rapid local iteration on an already-running dev cluster |
| **`job_cluster`** | Ephemeral cluster (`job_cluster_config`) | 3 to 6 minutes | Classic VPC/custom-runtime scheduled production jobs |
| **`workflow_job`** | Databricks Lakeflow / Workflow Job (`python_job_config`) | Varies by cluster | Complex orchestration or multi-task Python job configs |

### Overriding Compute Per Python Model

Configure `http_path` (or `submission_method` + `python_job_config`) directly on the Python model (or folder in `dbt_project.yml`) so SQL models continue using your SQL Warehouse untouched:

```yaml
# dbt_project.yml
models:
  my_databricks_project:
    marts:
      ml:
        +submission_method: serverless_cluster
        +materialized: table
```

## PySpark vs pandas DataFrames (and `ANSI_MODE` Gotcha)

Prefer **PySpark DataFrames** whenever datasets are larger than a few hundred megabytes so work stays distributed across Spark executors. If you return pandas DataFrames on Databricks, note an important **`ANSI_MODE`** (`spark.sql.ansi.enabled=true`) detail from `dbt-databricks`:

- **Regular `pandas` DataFrames**: `dbt-databricks` handles conversion automatically even under `ANSI_MODE`, falling back to `spark.createDataFrame()` when needed.
- **`pandas-on-Spark` DataFrames (`pyspark.pandas`)**: Can fail during conversion when `ANSI_MODE` is enabled; stick to native PySpark DataFrames or convert cleanly before returning.

## Python Models vs SQL Models: Key Differences

| Feature | SQL Model (`.sql`) | Python Model (`.py`) |
| :--- | :--- | :--- |
| **Jinja templating (`{{ }}`, `{% %}`)** | Yes | **No** (use Python variables & `dbt.config.get()`) |
| **Referencing upstream nodes** | `{{ ref('x') }}`, `{{ source('s', 't') }}` | `dbt.ref("x")`, `dbt.source("s", "t")` |
| **Incremental check** | `is_incremental()` (function) | `dbt.is_incremental` (boolean attribute) |
| **Supported materializations** | `view`, `table`, `incremental`, `ephemeral`, `materialized_view`, `streaming_table` | **`table` and `incremental` only** |
| **dbt unit tests (`unit_tests:`)** | Yes | No (use `pytest` + SQL `data_tests:`) |
| **Compute target** | SQL Warehouse (Photon) | Spark / Serverless Compute |

> [!Tip]
> **Keep Python models thin and modular**: Do filtering, joining, and type casting upstream inside SQL staging/intermediate models on Photon, then feed only the compact prepared dataset into a `.py` model so Spark cluster runtime stays short and inexpensive.

## Passing Project Variables (`var()`) Into Python

Use `dbt.config.get("var_name")` after configuring defaults in `dbt_project.yml` or YAML:

```yaml
# models/marts/ml/_ml__models.yml
models:
  - name: fct_customer_rfm_scores
    config:
      lookback_days: "{{ var('lookback_days', 30) }}"
```

```python
lookback_days = int(dbt.config.get("lookback_days"))
```

*(Note: `dbt.config.get()` reads values declared on the model's `config:` rather than arbitrary global `vars:` directly.)*

## Inspecting and Running Python Models

```bash
# Run only Python models (or exclude them during fast SQL iterations)
dbt build --select config.language:python
dbt build --exclude config.language:python

# Inspect generated wrapper script sent to Databricks
cat target/run/my_databricks_project/models/marts/ml/fct_customer_rfm_scores.py
```

## Common Python Model Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Writing `if dbt.is_incremental():` | `TypeError: 'bool' object is not callable` | Omit parentheses: `if dbt.is_incremental:` |
| Using Jinja `{{ ref('x') }}` inside `.py` | Python syntax error | Call `dbt.ref("x")` |
| Setting `materialized="view"` or `"ephemeral"` | Unsupported materialization error | Use `table` or `incremental` only |
| Returning `None` (forgetting `return df`) | Write failure | Always return a PySpark or pandas DataFrame |
| Collecting huge DataFrames with `.toPandas()` | Driver out-of-memory crash | Keep transformations distributed in PySpark |
| Running Python models against a SQL Warehouse HTTP path | Compute error / unsupported submission | Set `submission_method` (e.g., `serverless_cluster`) or cluster `http_path` |

## Key Takeaways

- **Use Python models selectively**: dbt stays SQL-first on Photon; reserve `.py` PySpark models for ML scoring, NLP, custom stats, or iterative logic awkward in SQL.
- **Follow the `model(dbt, session)` contract**: Use `dbt.config()`, `dbt.ref()`, `dbt.source()`, `dbt.this`, and boolean `dbt.is_incremental`, and return a PySpark (or pandas) DataFrame materialized as `table` or `incremental`.
- **Route compute cleanly**: Keep SQL models on your Serverless SQL Warehouse and configure `submission_method` (`serverless_cluster`, `all_purpose_cluster`, `job_cluster`, or `workflow_job`) specifically on `.py` models.
- **Test and document normally**: Attach Unity Catalog descriptions and SQL `data_tests:` in YAML just like SQL models; use `pytest` for Python unit logic since dbt `unit_tests:` apply to SQL only.
- **Pre-shape data in SQL first**: Filter and join cheaply in Photon SQL upstream so Spark spends less time crunching unnecessary columns and rows.

> [!Tip]
> **Exclude `.py` models during rapid SQL loops**: Pass `--exclude config.language:python` while iterating on staging or mart SQL so you avoid waiting for Spark jobs when only SQL models changed.
