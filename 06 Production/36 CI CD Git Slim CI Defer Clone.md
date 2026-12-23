# CI/CD, Git, Slim CI, --defer, and dbt clone

Rebuilding an entire 400-model Databricks warehouse on every pull request wastes Photon DBUs and forces engineers to wait 30 minutes for code reviews. Modern dbt **CI/CD** solves this with **Git-based PR workflows**, **Slim CI** (`state:modified+`), **deferral** (`--defer`), and **zero-copy Delta shallow clones** (`dbt clone`)—testing only what changed, safely isolated inside ephemeral schemas, in seconds to a few minutes.

## The Three-Tier CI/CD Strategy

Combine fast free checks with targeted Databricks runs so most bugs fail *before* touching a SQL Warehouse:

| Tier | Trigger | Commands | Databricks Cost | Catches |
| :--- | :--- | :--- | :--- | :--- |
| **1. Static checks** | Every PR push | `dbt parse`, `dbt lint` (v2), `dbt format --check` (v2), `dbt check` (v2 evaluator) | **Zero** (runs locally on CI runner) | YAML typos, deprecations, style, SQL syntax/columns/types (`strict`), DAG rules |
| **2. Slim CI** | Every PR push | `dbt build --select state:modified+ --defer --state ./prod_artifacts --target ci` | **Low** (changed nodes + downstream only) | Runtime SQL errors, `data_tests`, `unit_tests`, contracts |
| **3. Safe clone / dry-run** | Huge incremental edits / pre-release | `dbt clone --state ./prod_artifacts` or `dbt run --empty` | **Minimal** (metadata-only clones / 0 rows) | Destructive `MERGE`, schema evolution, DDL bugs |

## How Slim CI Works Step by Step

Slim CI compares your pull request branch against a saved **production baseline** (`manifest.json` from the last successful `main` deployment):

```text
Last successful `main` run --> uploads `manifest.json` to Unity Catalog Volume / S3 / ADLS / artifact store
                                                |
                                                v
PR opened (#142) --> CI runner downloads `prod_artifacts/manifest.json`
                 --> Compiles PR branch into `./target/manifest.json`
                 --> Diffs `./target/` vs `./prod_artifacts/` via `state:modified+`
                 --> Builds ONLY modified models + downstream into `test.ci_pr_142`
                 --> Resolves untouched upstream `ref()` calls to `prod.*` (`--defer`)
                 --> PR closes / merges --> Cleanup job drops `test.ci_pr_142`
```

### Understanding `--state`, `--defer`, and `--favor-state`

| Flag | Exact Behavior |
| :--- | :--- |
| **`--state ./prod_artifacts`** | Directory containing the baseline **production** `manifest.json` (never point at `./target`!) |
| **`--select state:modified+`** | Runs only changed/new nodes and all downstream descendants |
| **`--defer`** | Resolves unselected upstream `ref()` calls to the **prod** tables recorded inside `--state` |
| **`--favor-state`** | Forces unselected references to use `prod` even if an old stale copy already exists inside the PR schema |
| **`--fail-fast`** | Stops immediately on the first error to avoid burning extra CI DBUs |

```bash
# Canonical Slim CI command on Databricks
dbt build \
  --select state:modified+ \
  --defer \
  --favor-state \
  --state ./prod_artifacts \
  --target ci \
  --fail-fast
```

> [!Important]
> **Never pass `--state ./target`**: dbt overwrites `./target/manifest.json` at the start of the run. Always download or copy the production baseline into a separate directory (such as `./prod_artifacts`) first.

## `dbt clone`: Zero-Copy Delta Shallow Clones

When you modify an **incremental** model (for example, changing a `MERGE INTO` key or adding `on_schema_change`), running `state:modified+` inside an empty PR schema triggers a slow **full refresh** (`is_incremental() == false`) instead of testing the *incremental* code path.

**`dbt clone`** solves this on Databricks using **Delta Lake shallow clones** (`CREATE OR REPLACE TABLE ... SHALLOW CLONE ...`):

- **Zero duplicated storage**: Clones copy only Delta transaction metadata pointing to existing production Parquet files.
- **Near-instant setup**: Cloning a multi-terabyte table takes seconds instead of hours.
- **Safe experimentation**: Writes, `MERGE`s, and schema changes inside your `dev` or `ci` clone never touch production data.

```bash
# 1. Shallow-clone the current prod table into your isolated PR schema
dbt clone \
  --select state:modified \
  --state ./prod_artifacts \
  --target ci

# 2. Now run the PR's REAL incremental branch against the cloned prod table!
dbt build \
  --select state:modified+ \
  --defer \
  --state ./prod_artifacts \
  --target ci
```

*(Note: Shallow clones apply to Delta Lake tables. Views are recreated from SQL; ephemeral models are skipped; adding `--full-refresh` replaces existing cloned objects.)*

## Complete GitHub Actions Slim CI Workflow (Databricks)

Below is a practical PR workflow using **OAuth M2M** (Test Service Principal), ephemeral `ci_pr_<num>` schemas, and a saved production `manifest.json` stored outside `./target`:

```yaml
# .github/workflows/dbt_slim_ci.yml
name: dbt Slim CI

on:
  pull_request:
    branches: [main]
    types: [opened, synchronize, reopened]

jobs:
  slim_ci:
    runs-on: ubuntu-latest
    env:
      DATABRICKS_HOST: ${{ secrets.DATABRICKS_HOST }}
      DATABRICKS_DEV_HTTP_PATH: ${{ secrets.DATABRICKS_CI_HTTP_PATH }}
      DBT_ENV_SECRET_DATABRICKS_CLIENT_ID: ${{ secrets.DBT_CI_CLIENT_ID }}
      DBT_ENV_SECRET_DATABRICKS_CLIENT_SECRET: ${{ secrets.DBT_CI_CLIENT_SECRET }}
      DBT_CI_SCHEMA: "ci_pr_${{ github.event.pull_request.number }}"
      DBT_PROFILES_DIR: "./ci_profiles"

    steps:
      - name: Checkout PR branch
        uses: actions/checkout@v4

      - name: Set up Python & install dbt
        uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install dbt-core dbt-databricks   # Or install dbt v2 binary

      - name: Install dbt packages
        run: dbt deps

      - name: Fetch latest prod manifest.json into ./prod_artifacts
        run: |
          mkdir -p ./prod_artifacts
          # Example: download from Unity Catalog Volume, S3, ADLS, or GCS
          databricks fs cp dbfs:/Volumes/prod_ops/dbt_state/latest/manifest.json ./prod_artifacts/manifest.json

      - name: Run Slim CI build (modified + downstream, deferred to prod)
        run: |
          dbt build \
            --select state:modified+ \
            --defer \
            --favor-state \
            --state ./prod_artifacts \
            --target ci \
            --fail-fast
```

Pair it with **two companion workflows**:
1. **PR Close Cleanup** (`types: [closed]`): Runs `dbt run-operation drop_old_ci_schemas` (targeting exactly `ci_pr_${{ github.event.pull_request.number }}`) so Unity Catalog stays clean.
2. **CD Merge Job** (`on: push: branches: [main]`): Runs `dbt build --target prod` using the **Prod Service Principal** and uploads the newly generated `target/manifest.json` back to `/Volumes/prod_ops/dbt_state/latest/manifest.json` (remembering **never** to expose prod secrets to pull request jobs!).

## Subtle `state:modified` Gotchas

- **Metadata-only changes are skipped**: Editing `tags:` or `meta:` does **not** trigger `state:modified`.
- **Environment-dependent `env_var()` causes false positives**: If `sources.yml` or SQL interpolates `env_var('DBT_BRONZE_CATALOG')` and CI differs from prod, every downstream model looks "modified." Keep environment routing inside `generate_database_name` / `generate_schema_name` using `target.name`.
- **Large macro edits trigger big rebuilds**: Modifying a widely used macro marks every calling model `state:modified`, which is right for correctness—watch CI spend carefully and use `--fail-fast`.
- **dbt v2.0.20 UDF edge case**: YAML-only edits to a dbt `functions/` UDF signature without changing its SQL body can escape `state:modified` in `dbt 2.0.20`; check changed function YAML files explicitly in CI if you use `functions/`.
- **Deleted or renamed models leave orphans in `prod`**: Slim CI and `dbt build` do not automatically drop removed tables in Unity Catalog. Schedule a periodic orphan-cleanup macro (`dbt run-operation`) or handle drops explicitly during migration.

> [!Tip]
> **Remember CI needs `SELECT` on `prod` when using `--defer` or `dbt clone`**: Grant your Test/CI Service Principal `USE CATALOG`, `USE SCHEMA`, and `SELECT` (strictly read-only!) on production Bronze/Silver/Gold catalogs, and `MODIFY` exclusively inside the isolated `test` / `ci` catalog.

## Key Takeaways

- **Layer CI checks from cheapest to richest**: Run zero-cost static checks (`parse`, `lint`, `format`, `check`) first, **Slim CI** (`state:modified+ --defer --favor-state`) second, and `dbt clone` / `--empty` checks for risky incremental or DDL edits.
- **Protect the baseline manifest**: Always store production's `manifest.json` outside `./target` (for example, inside a Unity Catalog Volume or object storage bucket) and update it only after a successful `main` run.
- **Test real incremental paths with `dbt clone`**: On Databricks Delta Lake, `dbt clone` creates instant, zero-copy **shallow clones** so CI tests true `MERGE INTO` behavior rather than falling back to slow full refreshes.
- **Automate schema cleanup and isolate secrets**: Drop `ci_pr_<num>` schemas automatically when PRs close, and keep Production Service Principal credentials strictly off pull-request runners.
- **Watch `state:modified` nuances**: Keep `env_var()` out of SQL/source bodies to prevent false-positive full rebuilds, and remember `tags:` / `meta:` edits are skipped by design.

> [!Tip]
> **Run `dbt build --select state:modified+ --defer --state ./prod_artifacts` on your laptop too**: Developers can fetch the exact same read-only `prod` `manifest.json` locally and enjoy 10x faster feature iteration without rebuilding staging tables inside personal dev schemas.
