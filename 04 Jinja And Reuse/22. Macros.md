# Macros

A **macro** in dbt is a reusable Jinja function stored in a `.sql` file inside `macros/`. Whenever you catch yourself copy-pasting the same `CASE` expression, unit conversion, deduplication snippet, or Unity Catalog `GRANT` script across models, extract it into a macro so you maintain that logic in **one** place (DRY: *Don't Repeat Yourself*).

## Defining and Calling a Macro

Macros use `{% macro <name>(<args>) %}` and `{% endmacro %}`. Unlike models, the filename does not control the macro name (though matching them makes searching easier), and multiple related macros can live inside one `.sql` file.

```sql
-- macros/cents_to_dollars.sql
{% macro cents_to_dollars(column_name, scale=2) -%}
    CAST(TRY_CAST({{ column_name }} AS DECIMAL(18, {{ scale }})) / 100 AS DECIMAL(18, {{ scale }}))
{%- endmacro %}
```

Call it inside any model with `{{ ... }}` (positional or keyword arguments both work):

```sql
-- models/staging/stripe/stg_stripe__charges.sql
SELECT
    id AS charge_id,
    {{ cents_to_dollars('amount_cents') }} AS amount_usd,
    {{ cents_to_dollars(column_name='refund_cents', scale=4) }} AS refund_usd
FROM {{ source('raw_stripe', 'charges') }}
```

Compiled Databricks SQL (`target/compiled/`):

```sql
SELECT
    id AS charge_id,
    CAST(TRY_CAST(amount_cents AS DECIMAL(18, 2)) / 100 AS DECIMAL(18, 2)) AS amount_usd,
    CAST(TRY_CAST(refund_cents AS DECIMAL(18, 4)) / 100 AS DECIMAL(18, 4)) AS refund_usd
FROM prod_bronze.stripe_raw.charges
```

> [!Tip]
> **Remember whitespace hyphens (`-%}`)**: Using `{% macro ... -%}` and `{%- endmacro %}` trims stray newlines so compiled expressions drop cleanly inline inside `SELECT` lists without breaking indentation.

## Four Practical Macro Patterns on Databricks

### 1. SQL Expression Macros (Column Logic)

Short macros standardize recurring business math, safe division, or string cleaning across staging and mart layers:

```sql
-- macros/safe_divide.sql
{% macro safe_divide(numerator, denominator, default_value=0) -%}
    CASE
        WHEN {{ denominator }} IS NULL OR {{ denominator }} = 0 THEN {{ default_value }}
        ELSE CAST({{ numerator }} AS DOUBLE) / CAST({{ denominator }} AS DOUBLE)
    END
{%- endmacro %}
```

### 2. Operational / DDL Macros (`run-operation` and Hooks)

Macros can execute Databricks DDL directly via `run_query(...)` or `{% call statement(...) %}` for governance and housekeeping outside `SELECT` models (for example, granting Unity Catalog permissions or dropping stale PR schemas):

```sql
-- macros/grant_select_on_schema.sql
{% macro grant_select_on_schema(schema_name, principal_name) %}
    {% set grant_sql %}
        GRANT USE SCHEMA, SELECT
        ON SCHEMA {{ target.catalog }}.{{ schema_name }}
        TO `{{ principal_name }}`
    {% endset %}

    {% if execute %}
        {% do log("Executing: " ~ grant_sql, info=True) %}
        {% do run_query(grant_sql) %}
    {% endif %}
{% endmacro %}
```

### 3. Introspective Macros (`run_query()` + `{% if execute %}`)

Introspective macros query Databricks *at compile time* to inspect table contents or column lists before generating final SQL:

```sql
-- macros/get_distinct_values.sql
{% macro get_distinct_values(table_ref, column_name) %}
    {% set query %}
        SELECT DISTINCT {{ column_name }}
        FROM {{ table_ref }}
        WHERE {{ column_name }} IS NOT NULL
        ORDER BY 1
    {% endset %}

    {% if execute %}
        {% set results = run_query(query) %}
        {{ return(results.columns[0].values()) }}
    {% else %}
        {{ return([]) }}
    {% endif %}
{% endmacro %}
```

Notice two crucial details:
- **`{% if execute %}` guard**: During dbt's initial parse phase, `execute` is `false` and no query runs against Databricks. Returning a safe fallback (`[]`) prevents parse-time crashes.
- **`return(...)` vs printed SQL**: Use `return(...)` when a macro returns a Python-like value (a list, dict, or string) to another Jinja block, rather than printing SQL text directly.

> [!Important]
> **Introspective macros trade away static analysis in dbt v2**: Calling `run_query()` to build dynamic column lists forces warehouse round-trips during compilation and limits **dbt v2** ahead-of-time static checks (such as `static_analysis: strict`). Prefer static lists or plain SQL on contracted Gold marts.

### 4. Cross-Warehouse Dispatch (`adapter.dispatch`)

Packages that support multiple warehouses (such as Databricks, Snowflake, and BigQuery) route calls to dialect-specific implementations automatically using `adapter.dispatch()`:

```sql
{% macro current_ts_utc() %}
    {{ return(adapter.dispatch('current_ts_utc')()) }}
{% endmacro %}

{% macro databricks__current_ts_utc() %}
    CURRENT_TIMESTAMP()
{% endmacro %}

{% macro default__current_ts_utc() %}
    CURRENT_TIMESTAMP
{% endmacro %}
```

You rarely need `adapter.dispatch()` inside a single-warehouse Databricks project, though you will see it everywhere when reading package source code inside `dbt_packages/`.

## Running Macros Standalone (`dbt run-operation`)

You can invoke any operational macro directly from the CLI (or a Databricks Lakeflow Job / GitHub Action) without building models:

```bash
# Grant Unity Catalog read access to a Gold schema
dbt run-operation grant_select_on_schema \
  --args '{"schema_name": "gold_finance", "principal_name": "finance_analysts"}' \
  --target prod

# Common maintenance pattern: clean up stale PR CI schemas or run OPTIMIZE/VACUUM
dbt run-operation drop_old_ci_schemas --args '{"days_old": 7}'
```

Operational macros also plug straight into `on-run-start` and `on-run-end` hooks inside `dbt_project.yml`:

```yaml
on-run-end:
  - "{{ grant_select_on_schema('gold_finance', 'finance_analysts') }}"
```

## Macros vs Ephemeral Models vs UDFs vs Packages

| Tool | Runs Where? | Returns | Best Used For |
| :--- | :--- | :--- | :--- |
| **Macro** (`macros/*.sql`) | Compile time (Jinja) | Rendered SQL text or DDL action | Reusable expressions, pivots, Unity Catalog hooks, maintenance ops |
| **Ephemeral model** | Inlined as CTE in SQL | Reusable dataset / rows | Small shared row-level transforms wired into the DAG |
| **SQL/Python UDF** (`functions/`) | Runtime inside Databricks | Scalar or table value per row | Complex logic queried by **both** dbt and external BI/notebooks |
| **dbt Package** (`packages.yml`) | Compile time (shared macros) | Community macros, tests, generators | Standard utilities (`dbt_utils`) instead of reinventing wheels |

*(dbt 1.11+ and v2 add native `functions/` support for managing Databricks Unity Catalog UDFs as first-class DAG resources.)*

## Documenting and Debugging Macros

Document shared macros in `macros/_macros.yml` so teammates see descriptions and parameters inside dbt docs:

```yaml
version: 2

macros:
  - name: cents_to_dollars
    description: "Converts integer cent amounts to DECIMAL USD values safely via TRY_CAST."
    arguments:
      - name: column_name
        type: string
        description: "Numeric column containing amounts in cents."
      - name: scale
        type: integer
        description: "Decimal places for output (defaults to 2)."
```

### Helpful Macro Debugging Tools

- **`{% do log("msg", info=True) %}`**: Prints values to stdout during compilation or `run-operation` (without `info=True`, logs appear only in `logs/dbt.log`).
- **`{{ exceptions.raise_compiler_error("Clear error message") }}`**: Stops compilation loudly when a caller passes invalid arguments (for example, an unsupported environment or empty column list).
- **`dbt compile --select <model>`**: Shows the exact rendered Databricks SQL produced by every macro call inside `target/compiled/`.

## Common Macro Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Missing quotes when calling `{{ my_macro(amount) }}` | Jinja looks for undefined variable `amount` instead of text | Pass column names as strings: `{{ my_macro('amount') }}` |
| Using `run_query()` without `{% if execute %}` | `NoneType` error during parse phase | Gate warehouse queries with `{% if execute %}` |
| Using `return()` when printing SQL | SQL renders fine or returns blank depending on call site | Output SQL directly for inline SQL; use `return()` for Jinja values |
| Two macros sharing the same name | Unpredictable collision or parse error | Give project macros clear, descriptive unique names |
| Over-abstracting simple SQL into giant macros | Impossible for analysts to read or debug `target/compiled/` | Keep macros short and transparent; prefer plain SQL for one-offs |

## Key Takeaways

- **Macros keep transformation SQL DRY**: Wrap recurring conversions, `CASE` rules, pivots, and Unity Catalog DDL inside `{% macro %}` blocks in `macros/*.sql`.
- **Know expression vs operational macros**: Expression macros render inline SQL inside models; operational macros run standalone via `dbt run-operation` or `on-run-start` / `on-run-end` hooks.
- **Guard introspective macros with `{% if execute %}`**: Return safe fallbacks during parse mode, and keep dynamic `run_query()` macros out of strict dbt v2 contracted marts where possible.
- **Pick the right reuse tool**: Use macros for compile-time SQL generation, ephemeral models for tiny DAG CTEs, `functions/` UDFs for runtime reuse outside dbt, and packages (`dbt_utils`) before writing common utilities yourself.
- **Debug loudly**: Use `log(..., info=True)`, `exceptions.raise_compiler_error()`, and `dbt compile` to verify macro behavior before executing on Databricks.

> [!Tip]
> **Pass column names as quoted strings**: Calling `{{ cents_to_dollars('amount_cents') }}` passes the literal string `'amount_cents'` into Jinja, whereas unquoted `amount_cents` looks for a Jinja variable that does not exist (and silently expands to an empty string inside `SELECT`!).
