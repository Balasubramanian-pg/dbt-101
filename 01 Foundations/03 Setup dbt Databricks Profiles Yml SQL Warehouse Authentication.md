# Setting Up dbt with Databricks: profiles.yml, SQL Warehouses, and Authentication

Connecting dbt to Databricks requires three pieces: a running compute endpoint (ideally a Databricks SQL Warehouse), a `profiles.yml` configuration file linking your project to a Unity Catalog target, and a secure authentication method (OAuth for humans and CI/CD, with PATs reserved for legacy use). Once configured, `dbt debug` verifies the full path from your laptop or runner straight into Unity Catalog.

## Prerequisites and Unity Catalog Permissions

Before editing any YAML files, verify you have the required Databricks access:

- **Workspace access**: Your Databricks workspace URL on AWS, Azure, or GCP.
- **Compute permission**: `CAN USE` permission on a Databricks SQL Warehouse (Serverless or Pro).
- **Unity Catalog privileges**:
  - `USE CATALOG` on your target catalog (for example, `dev`).
  - `USE SCHEMA` and `CREATE TABLE` (plus `CREATE VIEW` / `CREATE MATERIALIZED VIEW` as needed) on your target schema.
  - `USE CATALOG`, `USE SCHEMA`, and `SELECT` on any source schemas declared in `sources.yml`.
- **Installed dbt engine**: Either **dbt v2** (Rust binary: `dbt` or `dbt-oss`) or **dbt v1** (`dbt-core` + `dbt-databricks`).

## Choosing and Configuring a Databricks SQL Warehouse

SQL Warehouses are the recommended compute target for SQL-based dbt projects because they include **Photon** acceleration, fast startup, built-in concurrency scaling, and SQL-first cost controls.

| Compute Option | Startup Time | Photon Engine | Best Used For |
| :--- | :--- | :--- | :--- |
| **Serverless SQL Warehouse** | Seconds | Always on | Default choice for local dev, CI, and production SQL models |
| **Pro SQL Warehouse** | 1 to 3 minutes | Enabled | Customer-managed VPC / networking requirements |
| **All-Purpose Cluster** | 3 to 6 minutes | Optional | Interactive notebooks or dbt Python models during dev |
| **Job Cluster** | 3 to 6 minutes | Optional | Scheduled PySpark / dbt Python models in production |

### Finding Your `host` and `http_path`

In the Databricks UI, navigate to **Compute** > **SQL Warehouses** > select your warehouse > open the **Connection details** tab:

- **`host`**: The workspace domain name only, with **no** `https://` prefix and **no** trailing slash (for example, `dbc-1234abcd-ef56.cloud.databricks.com` on AWS or `adb-1234567890.12.azuredatabricks.net` on Azure).
- **`http_path`**: The warehouse path starting with `/sql/1.0/warehouses/` followed by the warehouse ID (for example, `/sql/1.0/warehouses/a1b2c3d4e5f67890`). Cluster HTTP paths look different and follow `/sql/protocolv1/o/<org-id>/<cluster-id>`.

### Practical Warehouse Sizing Defaults

- **Development**: Serverless, `2X-Small` or `X-Small`, auto-stop set to **5 to 10 minutes**.
- **Production**: Serverless or Pro sized to your heaviest models, auto-stop tuned to avoid cold-start churn between frequent runs, and scaling max clusters aligned with concurrency requirements.

## How `profiles.yml` Works

`profiles.yml` tells dbt *where* to connect, *which* Unity Catalog namespace to write to, *how* to authenticate, and *how many* models to run in parallel. It stays separate from `dbt_project.yml` so credentials and personal developer targets never leak into Git.

### Where dbt Looks for `profiles.yml`

dbt searches in strict precedence order and stops at the first file it finds:

1. **CLI flag**: Directory passed via `--profiles-dir /path/to/dir`
2. **Environment variable**: Directory specified in `DBT_PROFILES_DIR`
3. **Current project folder**: `./profiles.yml` (commonly used in CI runners with env vars only)
4. **Default user home directory**: `~/.dbt/profiles.yml` (standard for local development)

### Connecting `dbt_project.yml` to `profiles.yml`

The top-level key in `profiles.yml` must match the `profile:` value inside `dbt_project.yml`:

```yaml
# dbt_project.yml
name: "my_analytics_project"
version: "1.0.0"
profile: "my_databricks_profile"   # Must match the top-level key in profiles.yml
```

### Core `profiles.yml` Fields for Databricks

| Key | Required | Description |
| :--- | :--- | :--- |
| `type` | Yes | Must be `databricks` |
| `host` | Yes | Workspace hostname without `https://` |
| `http_path` | Yes | SQL Warehouse or cluster HTTP path |
| `catalog` | Recommended | Unity Catalog catalog name (first part of `catalog.schema.table`) |
| `schema` | Yes | Default target schema (second part of `catalog.schema.table`) |
| `threads` | No (default `1`) | Max number of models dbt builds concurrently |
| `auth_type` | Recommended | Authentication mode (`oauth`, `databricks_cli`, etc.) |
| `token` | PAT only | Personal Access Token or Service Principal token (pass via `env_var()`) |
| `client_id` / `client_secret` | OAuth M2M | Service Principal credentials for headless CI/CD and production |
| `session_properties` | No | Spark/Databricks SQL session configs (for example, `ANSI_MODE: TRUE`) |
| `query_tags` | No | Custom key-value metadata attached to executed queries for cost attribution |

> [!Important]
> **Keep secrets out of Git**: Never commit raw tokens or client secrets into a repository. Store them in environment variables (ideally prefixed with `DBT_ENV_SECRET_` so dbt automatically redacts them from logs and error messages).

## Authentication Methods on Databricks

`dbt-databricks` supports four main authentication patterns depending on whether a human developer or an automated runner is connecting.

| Method | Who Uses It | Secret Lifespan | Recommended? |
| :--- | :--- | :--- | :--- |
| **OAuth U2M** (User-to-Machine) | Local developers | 1 hour (auto-refreshed) | Yes (best for local dev) |
| **OAuth M2M** (Machine-to-Machine) | CI/CD, Airflow, production runners | 1 hour (minted per session) | Yes (best for automation) |
| **Personal Access Token (PAT)** | Legacy scripts, quick tests | Long-lived until expiry | No (legacy; manual rotation) |
| **OAuth Token Federation / CLI auth** | Federated cloud identities, local Databricks CLI | Short-lived | Yes (when using existing IdP or CLI profile) |

### 1. OAuth U2M (Local Development)

OAuth U2M opens your browser on the first run, authenticates against your Databricks SSO identity, and caches short-lived tokens (1 hour default) with automatic refresh. No static secret sits on disk.

```yaml
my_databricks_profile:
  target: dev
  outputs:
    dev:
      type: databricks
      host: dbc-1234abcd-ef56.cloud.databricks.com
      http_path: /sql/1.0/warehouses/a1b2c3d4e5f67890
      catalog: dev
      schema: analytics_alice
      auth_type: oauth
      threads: 4
```

*Note: On Azure Databricks workspaces, you may need to pass the standard `client_id` if required by your tenant's OAuth app configuration. Your Databricks account admin controls whether the dbt OAuth app is enabled (enabled by default in standard setups).*

### 2. OAuth M2M (CI/CD and Production)

For headless automation without a browser, create a **Databricks Service Principal**, generate an OAuth secret, grant it Unity Catalog permissions, and supply `client_id` and `client_secret` via environment variables:

```yaml
my_databricks_profile:
  target: prod
  outputs:
    prod:
      type: databricks
      host: "{{ env_var('DATABRICKS_HOST') }}"
      http_path: "{{ env_var('DATABRICKS_HTTP_PATH') }}"
      catalog: prod
      schema: core
      auth_type: oauth
      client_id: "{{ env_var('DBT_ENV_SECRET_DATABRICKS_CLIENT_ID') }}"
      client_secret: "{{ env_var('DBT_ENV_SECRET_DATABRICKS_CLIENT_SECRET') }}"
      threads: 8
```

### 3. Personal Access Token (Legacy)

Databricks treats PATs as a legacy authentication mechanism. If you must use one temporarily (for example, in a sandbox), always read it from an environment variable rather than pasting `dapi...` directly into YAML:

```yaml
my_databricks_profile:
  target: dev
  outputs:
    dev:
      type: databricks
      host: dbc-1234abcd-ef56.cloud.databricks.com
      http_path: /sql/1.0/warehouses/a1b2c3d4e5f67890
      catalog: dev
      schema: analytics_alice
      token: "{{ env_var('DBT_ENV_SECRET_DATABRICKS_TOKEN') }}"
      threads: 4
```

### 4. Databricks CLI Authentication

If you already authenticate locally using the Databricks CLI (`databricks auth login`), you can delegate profile authentication with `auth_type: databricks_cli`:

```yaml
      auth_type: databricks_cli
```

> [!Important]
> **Avoid mixing auth environment variables**: The Databricks SDK rejects configurations where multiple auth credentials exist simultaneously. For example, having an unused `DATABRICKS_TOKEN` exported in your shell can cause an explicit OAuth M2M profile (`client_id` and `client_secret`) to fail during `dbt debug`.

## Production-Ready Multi-Environment `profiles.yml`

Combining `dev`, `ci`, and `prod` targets into a single template driven by `DBT_TARGET` keeps local dev fast and CI/CD completely automated:

```yaml
my_databricks_profile:
  target: "{{ env_var('DBT_TARGET', 'dev') }}"
  outputs:
    dev:
      type: databricks
      host: "{{ env_var('DATABRICKS_HOST') }}"
      http_path: "{{ env_var('DATABRICKS_DEV_HTTP_PATH') }}"
      catalog: dev
      schema: "{{ env_var('DBT_DEV_SCHEMA') }}"
      auth_type: oauth
      threads: 4
      session_properties:
        ANSI_MODE: TRUE
      query_tags:
        env: dev
        team: analytics

    ci:
      type: databricks
      host: "{{ env_var('DATABRICKS_HOST') }}"
      http_path: "{{ env_var('DATABRICKS_DEV_HTTP_PATH') }}"
      catalog: dev
      schema: "{{ env_var('DBT_CI_SCHEMA') }}"
      auth_type: oauth
      client_id: "{{ env_var('DBT_ENV_SECRET_DATABRICKS_CLIENT_ID') }}"
      client_secret: "{{ env_var('DBT_ENV_SECRET_DATABRICKS_CLIENT_SECRET') }}"
      threads: 4
      query_tags:
        env: ci
        team: analytics

    prod:
      type: databricks
      host: "{{ env_var('DATABRICKS_HOST') }}"
      http_path: "{{ env_var('DATABRICKS_PROD_HTTP_PATH') }}"
      catalog: prod
      schema: core
      auth_type: oauth
      client_id: "{{ env_var('DBT_ENV_SECRET_DATABRICKS_CLIENT_ID') }}"
      client_secret: "{{ env_var('DBT_ENV_SECRET_DATABRICKS_CLIENT_SECRET') }}"
      threads: 8
      query_tags:
        env: prod
        team: analytics
```

If you run dbt natively inside **Databricks Lakeflow Jobs** (using the built-in dbt task type), Databricks can generate and inject workspace connection credentials automatically at runtime, removing the need to manage static `profiles.yml` secrets inside the job repo.

## Tuning `threads`, `session_properties`, and `query_tags`

- **`threads`**: Controls how many independent DAG branches dbt executes concurrently. Setting `threads` too low leaves your SQL Warehouse underutilized and drags out total run time; setting `threads` higher than your warehouse's query concurrency queues queries internally. Start at `4` for dev on a small warehouse and `8` to `16` for larger multi-cluster production warehouses.
- **`session_properties`**: Passes Databricks SQL configuration parameters automatically when dbt opens connections (for instance, enabling `ANSI_MODE: TRUE` so invalid casts fail loudly instead of silently returning `NULL`).
- **`query_tags`**: Stamps metadata tags directly onto every executed SQL query. Combined with Databricks system billing tables (`system.billing.usage` and `system.query.history`), you can report exact DBU spend by team, environment, or dbt model.

## Step-by-Step Verification and Testing

After installing dbt and saving `~/.dbt/profiles.yml`, initialize or navigate to your project and run a connection check:

```bash
# Optional: interactive project and profiles.yml wizard
dbt init my_analytics_project

# Set required env vars (example for local OAuth U2M)
export DATABRICKS_HOST="dbc-1234abcd-ef56.cloud.databricks.com"
export DATABRICKS_DEV_HTTP_PATH="/sql/1.0/warehouses/a1b2c3d4e5f67890"
export DBT_DEV_SCHEMA="analytics_alice"

# Verify profile parsing, auth, and live Databricks connection
dbt debug

# If running dbt v2 alongside v1 via alias
dbtf debug

# Test a specific target and explicit profiles directory
dbt debug --target prod --profiles-dir ./ci_profiles
```

A healthy `dbt debug` output confirms:
- `profiles.yml file [OK found and valid]`
- `dbt_project.yml file [OK found and valid]`
- `Connection test: [OK connection ok]`

## Troubleshooting Common Setup Errors

| Symptom / Error | Likely Cause | Fix |
| :--- | :--- | :--- |
| `Could not find profile named ...` | `profile:` in `dbt_project.yml` does not match the top-level key in `profiles.yml`, or wrong search path | Match exact spelling or pass `--profiles-dir` |
| Connection fails / malformed URL | `host` includes `https://` or trailing `/` | Use bare hostname only (e.g., `adb-xxx.azuredatabricks.net`) |
| `404` or HTTP path error | Copied workspace URL instead of warehouse HTTP path, or warehouse ID typo | Copy exact `http_path` from **Connection details** |
| `Multiple authentication methods` | Unused `DATABRICKS_TOKEN` env var conflicts with OAuth `client_id` / `client_secret` | Unset conflicting auth env vars before running dbt |
| `PERMISSION_DENIED` on run | Missing Unity Catalog grants or `CAN USE` on warehouse | Grant `USE CATALOG`, `USE SCHEMA`, `CREATE TABLE`, and warehouse `CAN USE` |
| `Env var required but not provided` | Shell session or CI runner lacks exported variables | Export missing vars or load `.env` safely into the runner |
| Timeout during `dbt debug` | Cold warehouse starting up, corporate proxy, or IP access list blocking runner | Check workspace IP allowlist / PrivateLink and retry once warehouse is running |

## Key Takeaways

- **Three inputs define a Databricks connection**: `host` (bare domain), `http_path` (SQL Warehouse path), and Unity Catalog target (`catalog` + `schema`), stored in `profiles.yml` outside Git.
- **Prefer Serverless SQL Warehouses**: They offer fast startup, built-in Photon acceleration, and auto-stop cost controls compared to all-purpose clusters.
- **Use OAuth over PATs**: OAuth U2M eliminates local static secrets for developers, while OAuth M2M (Service Principal `client_id` + `client_secret` stored in `DBT_ENV_SECRET_*` env vars) handles CI/CD and production cleanly.
- **Watch for conflicting auth env vars**: Never leave an unused `DATABRICKS_TOKEN` exported in an environment configured for OAuth M2M.
- **Match `threads` and tag queries**: Tune `threads` to warehouse concurrency limits and attach `query_tags` so compute spend maps clearly to teams, environments, and models.

> [!Tip]
> **Name secret env vars with `DBT_ENV_SECRET_`**: Prefixing sensitive variables such as `DBT_ENV_SECRET_DATABRICKS_CLIENT_SECRET` tells dbt to automatically redact those values from console logs, tracebacks, and CI artifacts.
