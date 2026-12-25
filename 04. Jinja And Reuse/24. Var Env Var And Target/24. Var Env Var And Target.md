# var(), env_var(), and target

Hardcoding dates, credentials, catalog names, or environment checks directly into SQL makes a dbt project impossible to run safely across local development, CI, and production. dbt solves this with three built-in Jinja tools: **`var()`** for parameterized business/project values, **`env_var()`** for secrets and runtime environment settings, and **`target`** for inspecting the active Databricks connection profile.

## Quick Comparison: When to Use Each

| Feature | `var('name', default)` | `env_var('NAME', default)` | `target.<attr>` |
| :--- | :--- | :--- | :--- |
| **Primary purpose** | Parameterize **data/business logic** (dates, windows, flags) | Inject **secrets and external runtime config** | Read **active connection metadata** from `profiles.yml` |
| **Defined in** | `dbt_project.yml` (`vars:`) or CLI `--vars` | OS shell, CI secrets, `.env` file, or dbt platform | Active output block in `profiles.yml` |
| **Safe for secrets?** | **No** (stored in Git or CLI history) | **Yes** (use `DBT_ENV_SECRET_` prefix) | Read-only (credentials excluded) |
| **Where usable** | Models, macros, tests, hooks, YAML configs | Anywhere Jinja renders (`profiles.yml`, `dbt_project.yml`, YAML, SQL) | Anywhere Jinja renders after profile loads |
| **Missing value behavior** | Raises error unless default passed | Raises error unless default passed | Always populated by dbt |

## 1. `var()`: Project and Runtime Parameters

Use **`var()`** for values that control *how transformations behave* without changing code between runs: backfill start dates, lookback windows, timezone settings, or feature flags.

### Defining Variables in `dbt_project.yml`

```yaml
# dbt_project.yml
name: "my_databricks_project"
version: "1.0.0"

vars:
  # Global vars available to every model and package
  start_date: "2024-01-01"
  lookback_days: 3
  excluded_test_domains:
    - "example.com"
    - "test.internal"

  # Package-scoped vars (prevents name collisions)
  "dbt_date:time_zone": "UTC"
```

### Reading `var()` in SQL and Passing Defaults

Always pass a sensible fallback when a variable is optional so compiling a model never surprises teammates:

```sql
-- models/marts/core/fct_events.sql
SELECT
    event_id,
    user_id,
    event_ts
FROM {{ ref('stg_app__events') }}
WHERE event_ts >= DATE '{{ var("start_date", "2024-01-01") }}'

{% if is_incremental() %}
  AND event_ts >= CURRENT_DATE() - INTERVAL {{ var("lookback_days", 3) }} DAYS
{% endif %}
```

### Overriding `var()` From the CLI

Pass YAML or JSON dictionaries with `--vars` to trigger backfills or temporary overrides without editing Git files:

```bash
# Override start_date and lookback_days for a one-time backfill
dbt build \
  --select fct_events \
  --vars '{"start_date": "2026-01-01", "lookback_days": 14}'
```

### `var()` Precedence (Highest to Lowest)

1. **CLI `--vars`** (runtime override)
2. **`dbt_project.yml` `vars:`** (project default)
3. **Inline default argument** (`var('key', 'fallback')`)

In dbt v2, project-level configs can also consume `var()` directly (for example, `+schema: "{{ var('custom_schema') }}"`).

## 2. `env_var()`: Secrets and External Environment Context

Use **`env_var()`** whenever a value belongs *outside* Git: Databricks tokens, OAuth Service Principal credentials, runner hostnames, or dynamic catalog overrides.

### Basic Usage and Required Quoting in YAML

In YAML files, **quote the entire Jinja string** so YAML does not misread `{}` as an inline dictionary:

```yaml
# profiles.yml excerpt
host: "{{ env_var('DATABRICKS_HOST') }}"
http_path: "{{ env_var('DATABRICKS_HTTP_PATH') }}"
client_secret: "{{ env_var('DBT_ENV_SECRET_DATABRICKS_CLIENT_SECRET') }}"
schema: "{{ env_var('DBT_DEV_SCHEMA', 'analytics_sandbox') }}"
```

If an environment variable is missing and no default is supplied, dbt stops compilation with an explicit error (in dbt v2.0+: `'env_var': environment variable 'KEY' not found`).

### Auto-Loading Local `.env` Files (dbt v1.12+ and v2)

Starting in **dbt v1.12** and **dbt v2**, the dbt CLI and official VS Code extension automatically load variables from a `.env` file in your current working directory (usually your project root):

```text
# .env (always add to .gitignore!)
DATABRICKS_HOST=dbc-1234abcd-ef56.cloud.databricks.com
DATABRICKS_HTTP_PATH=/sql/1.0/warehouses/a1b2c3d4e5f67890
DBT_DEV_SCHEMA=analytics_alice
```

Shell environment variables always take precedence over `.env` values. Never commit `.env` to Git.

### Reserved Environment Variable Prefixes

| Prefix | Special Behavior | Where It Matters |
| :--- | :--- | :--- |
| **`DBT_ENV_SECRET_`** | Marks the value as secret and **redacts it** from logs, console output, and error messages | Local CLI, CI/CD, the dbt platform |
| **`DBT_ENV_CUSTOM_ENV_`** | Strips prefix and writes the value into the `env` section of artifact metadata (`manifest.json`, `run_results.json`) | CI/CD auditing and dbt platform |
| **`DBT_`** | Required prefix for custom user env vars inside **the dbt platform** (keys forced uppercase) | the dbt platform UI and API |
| **`_DBT_`** | Reserved internal namespace for dbt-defined runtime flags (custom `_DBT_` vars deprecated since v1.10) | Avoid for custom variables |

> [!Important]
> **Watch `env_var()` inside `state:modified` Slim CI checks**: Placing `{{ env_var('DBT_BRONZE_CATALOG') }}` directly inside `sources.yml` or model SQL can cause false-positive `state:modified` detections whenever the value differs between `dev`/`ci` and `prod` manifests. Prefer `target.name` logic in `generate_database_name` / `generate_schema_name` where possible.

### Environment Variable Precedence on the dbt Platform

When a variable is set in multiple places inside **the dbt platform**, the highest match wins:

1. Job-level override (production/CI) or personal developer override (Studio IDE)
2. Environment-level value
3. Project-level default

## 3. `target`: Inspecting the Active Connection Profile

The **`target`** Jinja object exposes read-only metadata about whichever output block inside `profiles.yml` is active for the current run (set via default `target:` or `--target`).

### Essential `target` Attributes on Databricks

| Attribute | Example (`dev` target) | Example (`prod` target) |
| :--- | :--- | :--- |
| **`target.name`** | `'dev'` | `'prod'` |
| **`target.type`** | `'databricks'` | `'databricks'` |
| **`target.database`** *(maps to `catalog:`)* | `'dev'` | `'prod'` |
| **`target.schema`** | `'analytics_alice'` | `'core'` |
| **`target.threads`** | `4` | `8` |
| **`target.profile_name`** | `'my_databricks_profile'` | `'my_databricks_profile'` |
| **`target.target_name`** | `'dev'` | `'prod'` |

### Common Practical Uses of `target`

**1. Clean production schemas vs isolated dev schemas (`macros/generate_schema_name.sql`):**

```sql
{% macro generate_schema_name(custom_schema_name, node) -%}
    {%- if custom_schema_name is none -%}
        {{ target.schema }}
    {%- elif target.name == 'prod' -%}
        {{ custom_schema_name | trim }}
    {%- else -%}
        {{ target.schema }}_{{ custom_schema_name | trim }}
    {%- endif -%}
{%- endmacro %}
```

**2. Fast development sampling to save Databricks DBUs:**

```sql
SELECT
    event_id,
    user_id,
    event_ts
FROM {{ source('raw_events', 'clickstream') }}

{% if target.name in ['dev', 'ci'] %}
WHERE event_ts >= CURRENT_TIMESTAMP() - INTERVAL 3 DAYS
{% endif %}
```

**3. Safe environment-aware `database` switching for sources (`_sources.yml`):**

```yaml
sources:
  - name: raw_stripe
    database: "{{ 'prod_bronze' if target.name == 'prod' else 'dev_bronze' }}"
    schema: stripe_raw
```

**4. Materialize lighter during local development:**

```sql
{{ config(
    materialized='table' if target.name == 'prod' else 'view'
) }}
```

> [!Tip]
> **Avoid diverging `dev` and `prod` logic too far**: Using `target.name == 'dev'` for **row filtering** (date sampling) saves significant Databricks compute, yet changing core transformation formulas or joins by environment hides production bugs until deployment.

## Choosing Between All Three in Practice

Combine them cleanly when each plays its proper role:

- **`target`**: Controls *environment routing* (`dev` vs `ci` vs `prod` schemas, catalogs, light dev sampling).
- **`var()`**: Controls *analytical parameters* (lookback windows, backfill dates, currency defaults, timezone settings).
- **`env_var()`**: Supplies *external runtime secrets and host config* (OAuth secrets, workspace hostnames, `DBT_TARGET`).

## Common Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Unquoted `host: {{ env_var('HOST') }}` in YAML | YAML syntax error (parsed as dict) | Quote the whole string: `host: "{{ env_var('HOST') }}"` |
| Storing tokens inside `dbt_project.yml` `vars:` | Secrets leaked permanently into Git history | Move secrets to env vars named `DBT_ENV_SECRET_*` |
| Forgetting `.env` in `.gitignore` | Local credentials committed to repo | Add `.env` to `.gitignore` immediately |
| Putting `env_var()` without fallback for dev-only keys | CI or other devs crash on parse | Add a safe default: `env_var('KEY', 'default')` |
| Naming custom env vars `_DBT_*` | Deprecation warning (reserved namespace) | Use `DBT_ENV_CUSTOM_ENV_` or plain project prefixes |
| Changing business logic when `target.name == 'dev'` | Bugs pass locally and break in prod | Limit `target` checks to routing, sizing, and row sampling |

## Key Takeaways

- **`var()` parameterizes logic**: Define defaults under `vars:` in `dbt_project.yml`, supply inline fallbacks, and override dynamically with `--vars` for backfills.
- **`env_var()` protects secrets and decouples runners**: Always quote Jinja strings in YAML, prefix secrets with `DBT_ENV_SECRET_`, and leverage automatic `.env` loading in **dbt v1.12+ and v2** (gitignored).
- **Respect reserved prefixes**: Use `DBT_ENV_CUSTOM_ENV_` for metadata artifacts, `DBT_` on **the dbt platform**, and avoid `_DBT_` (reserved by dbt).
- **`target` keeps code environment-aware**: Read `target.name`, `target.database` (catalog), `target.schema`, `target.type`, and `target.threads` to route schemas safely and sample data cheaply in `dev`/`ci`.
- **Keep dev/prod parity honest**: Sample rows or tune materializations by `target.name`, never alter core business calculations between environments.

> [!Tip]
> **Verify resolved targets before backfills**: Run `dbt compile --target prod --vars '{"start_date": "2026-01-01"}'` and inspect `target/compiled/` to confirm your exact catalog, schema, date predicate, and target logic before executing writes on Databricks.
