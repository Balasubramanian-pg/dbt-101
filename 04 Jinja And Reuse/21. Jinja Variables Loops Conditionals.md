# Jinja: Variables, Loops, and Conditionals

**Jinja** is the templating engine embedded inside dbt SQL and YAML files. It turns static SQL into programmable templates using variables, loops, and conditionals. Crucially, Jinja executes at **compile time** on your machine or CI runner: Databricks never sees Jinja syntax, only the pure rendered SQL written into `target/compiled/` and `target/run/`.

## The Three Jinja Delimiters

Every Jinja expression in dbt uses one of three tag pairs:

| Delimiter | Name | Purpose | Example |
| :--- | :--- | :--- | :--- |
| **`{{ ... }}`** | Expression | Evaluates and **prints** output directly into SQL | `{{ ref('stg_orders') }}` |
| **`{% ... %}`** | Statement | Controls logic (variables, `if`, `for`, `macro`); prints nothing itself | `{% if is_incremental() %}` |
| **`{# ... #}`** | Comment | Stripped completely before parsing and compilation | `{# Disabled ref('old_model') #}` |

### Whitespace Control (`-`)

Jinja statements normally leave blank lines behind in compiled SQL. Adding a hyphen inside the delimiter (`{%-`, `-%}`, `{{-`, `-}}`) trims surrounding whitespace so `target/compiled/` stays clean and readable:

```sql
{%- set cols = ['order_id', 'customer_id'] -%}
```

> [!Important]
> **Use `{# ... #}` to comment out Jinja**: Standard SQL comments (`--` or `/* ... */`) do **not** stop Jinja from evaluating `{{ ref() }}` or `{{ source() }}`. Only Jinja comments (`{# ... #}`) disable calls cleanly without leaving ghost edges in the DAG.

## Variables: `{% set %}`, `var()`, and `env_var()`

dbt gives you three distinct variable mechanisms depending on scope and sensitivity:

| Mechanism | Scope | Where Defined | Best Used For |
| :--- | :--- | :--- | :--- |
| **`{% set x = ... %}`** | Single model or macro file | Inline in SQL | Local lists, dicts, reusable column sets |
| **`{{ var('name', default) }}`** | Entire dbt project | `dbt_project.yml` (`vars:`) or CLI `--vars` | Business dates, thresholds, backfill windows |
| **`{{ env_var('NAME', default) }}`** | Runtime process / shell | OS shell, CI secrets, container env | Secrets, tokens, `DBT_TARGET`, runner paths |

### 1. Local Variables (`{% set %}`)

```sql
{% set payment_methods = ['credit_card', 'bank_transfer', 'gift_card'] %}
{% set tax_rate = 0.08 %}
{% set region_map = {'US': 'North America', 'DE': 'Europe', 'IN': 'Asia'} %}
```

Combine strings in Jinja using the tilde operator **`~`** (not `+`), for example: `{{ 'stg_' ~ source_name ~ '__orders' }}`.

### 2. Project Variables (`var()`)

Define defaults inside `dbt_project.yml`:

```yaml
# dbt_project.yml
vars:
  start_date: "2024-01-01"
  lookback_days: 3
```

Read them inside SQL with an optional fallback value:

```sql
SELECT
    order_id,
    order_date,
    order_amount_usd
FROM {{ ref('stg_orders') }}
WHERE order_date >= DATE '{{ var("start_date") }}'
```

Override them at runtime from the CLI without editing any files:

```bash
dbt build --select fct_orders --vars '{"start_date": "2026-01-01", "lookback_days": 7}'
```

### 3. Environment Variables (`env_var()`)

Use `env_var()` for credentials and environment-specific settings (prefix sensitive secrets with `DBT_ENV_SECRET_` so dbt redacts them from logs):

```yaml
# profiles.yml excerpt
client_secret: "{{ env_var('DBT_ENV_SECRET_DATABRICKS_CLIENT_SECRET') }}"
schema: "{{ env_var('DBT_DEV_SCHEMA', 'analytics_sandbox') }}"
```

## Loops (`{% for ... in ... %}`)

Loops eliminate repetitive copy-paste SQL when building pivoted metrics, `UNION ALL` stacks, or repetitive `COALESCE` / `CAST` columns.

### Classic Example: Dynamic Pivot

**Jinja source** (`models/intermediate/int_order_payments__pivoted.sql`):

```sql
{%- set payment_methods = ['credit_card', 'bank_transfer', 'gift_card'] -%}

SELECT
    order_id,
    {%- for method in payment_methods %}
    SUM(CASE WHEN payment_method = '{{ method }}' THEN amount_usd ELSE 0 END) AS {{ method }}_amount_usd
    {%- if not loop.last %},{% endif %}
    {%- endfor %}
FROM {{ ref('stg_stripe__payments') }}
GROUP BY order_id
```

**Compiled Databricks SQL** (`target/compiled/`):

```sql
SELECT
    order_id,
    SUM(CASE WHEN payment_method = 'credit_card' THEN amount_usd ELSE 0 END) AS credit_card_amount_usd,
    SUM(CASE WHEN payment_method = 'bank_transfer' THEN amount_usd ELSE 0 END) AS bank_transfer_amount_usd,
    SUM(CASE WHEN payment_method = 'gift_card' THEN amount_usd ELSE 0 END) AS gift_card_amount_usd
FROM prod.silver.stg_stripe__payments
GROUP BY order_id
```

### Useful `loop` Helper Properties

| Property | Value |
| :--- | :--- |
| **`loop.first`** | `True` on the first iteration |
| **`loop.last`** | `True` on the last iteration (ideal for avoiding trailing commas) |
| **`loop.index`** | 1-based iteration counter (`1, 2, 3, ...`) |
| **`loop.index0`** | 0-based iteration counter (`0, 1, 2, ...`) |
| **`loop.length`** | Total number of items in the sequence |

*Databricks note:* When values are static and well-known, compare readability against native Databricks SQL `PIVOT` clauses. Jinja loops excel when you want uniform column names and zero-filled `COALESCE` logic across dynamic inputs.

## Conditionals (`{% if %}`, `{% elif %}`, `{% else %}`)

Conditionals tailor compiled SQL to the target environment, execution mode, or variable values.

### 1. Limit Data Volume in Development (Save Databricks DBUs)

```sql
SELECT
    event_id,
    user_id,
    event_ts
FROM {{ source('raw_events', 'clickstream') }}

{% if target.name == 'dev' %}
-- Only scan the last 3 days during local development
WHERE event_ts >= CURRENT_TIMESTAMP() - INTERVAL 3 DAYS
{% endif %}
```

In `dev`, developers iterate quickly on tiny data slices; in `prod`, the `WHERE` filter disappears completely and Databricks processes the full table.

### 2. Incremental Watermark Filtering

```sql
SELECT
    order_id,
    updated_at,
    order_status
FROM {{ ref('stg_orders') }}

{% if is_incremental() %}
WHERE updated_at >= (SELECT MAX(updated_at) FROM {{ this }})
{% endif %}
```

### 3. Guarding Warehouse-Dependent Logic With `execute`

During the *parse* phase, dbt has not connected to Databricks yet to run introspective queries. Wrap warehouse-querying Jinja (such as `run_query(...)`) inside `{% if execute %}` so parsing never crashes with empty results.

## Handy Built-In Jinja Filters

Apply filters with the pipe operator **`|`** inside expressions:

| Filter | Example | Output |
| :--- | :--- | :--- |
| `\| lower` / `\| upper` | `{{ 'Orders' \| lower }}` | `'orders'` |
| `\| trim` | `{{ ' gold ' \| trim }}` | `'gold'` |
| `\| replace(old, new)` | `{{ 'a-b' \| replace('-', '_') }}` | `'a_b'` |
| `\| join(sep)` | `{{ ['a', 'b'] \| join(', ') }}` | `'a, b'` |
| `\| length` | `{{ ['a', 'b', 'c'] \| length }}` | `3` |
| `\| default(val)` | `{{ my_var \| default('USD') }}` | `'USD'` if undefined |

## Keeping Jinja Clean and dbt v2-Friendly

Jinja is powerful, yet **readable SQL usually beats clever Jinja**:

- **Don't hide simple SQL behind loops**: If a teammate takes longer to read the Jinja template than the compiled SQL, write plain SQL instead.
- **Respect static analysis (dbt v2)**: The Rust-based **dbt v2** compiler shines on clear SQL. Heavily dynamic introspective queries that change column names at runtime can break `static_analysis: strict` and enforced Gold mart contracts.
- **Inspect output constantly**: Always check `target/compiled/` (or run `dbt compile --select model_name`) after writing a new loop or conditional to confirm commas, quotes, and indentation are valid Databricks SQL.
- **Promote repeated Jinja into macros**: Once the same Jinja snippet appears in two models, extract it into a reusable macro under `macros/` (covered next).

## Common Jinja Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Trailing comma after the last loop item | Databricks syntax error near `FROM` | Wrap comma in `{% if not loop.last %},{% endif %}` |
| Using `+` to concatenate strings | Jinja adds numbers or throws type error | Use `~` (e.g., `'prefix_' ~ name`) |
| Commenting out `{{ ref() }}` with `--` | Ghost DAG dependency persists | Wrap with `{# ... #}` |
| Forgetting quotes around strings in SQL output | `WHERE status = {{ s }}` renders `status = active` | Write `WHERE status = '{{ s }}'` |
| Omitting default value on optional `var()` | Parse failure if key missing from `dbt_project.yml` | Pass fallback: `var('days', 3)` |
| Calling `run_query()` without `{% if execute %}` | Returns `None` during parse phase | Gate introspective calls with `{% if execute %}` |

## Key Takeaways

- **Jinja runs before Databricks**: dbt evaluates expressions (`{{ }}`), statements (`{% %}`), and comments (`{# #}`) locally at compile time so Databricks receives pure SQL.
- **Choose the right variable scope**: Use `{% set %}` for local model values, `var()` for project/CLI parameters, and `env_var()` (prefixed with `DBT_ENV_SECRET_` for secrets) for runtime configs.
- **Automate repetition cleanly**: Use `{% for %}` with `loop.last` to eliminate trailing commas in dynamic pivots or stacked selects, and `{% if %}` for `target.name == 'dev'` sampling and `is_incremental()` filters.
- **Stay readable and verify compiled SQL**: Favor clear SQL over over-engineered Jinja, protect Gold contracts from dynamic schemas, and run `dbt compile` to inspect `target/compiled/`.

> [!Tip]
> **Watch `target/compiled/` while authoring Jinja**: Keep the compiled SQL file open in a split pane inside VS Code (or use the dbt VS Code extension's live compiled SQL preview) so every missing quote, space, or trailing comma jumps out before you spend Databricks compute.
