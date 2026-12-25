# Dev, Test (CI), and Prod Environments on Databricks

Running transformations directly against production tables guarantees broken executive dashboards sooner or later. A mature dbt deployment on Databricks isolates **development (`dev`)**, **automated testing / CI (`test` or `ci`)**, and **production (`prod`)** using Unity Catalog boundaries, distinct Service Principals, right-sized SQL Warehouses, and trunk-based Git promotion.

## The Three Core Environments

| Dimension | `dev` (Development) | `test` / `ci` (Pull Request CI) | `prod` (Production) |
| :--- | :--- | :--- | :--- |
| **Git branch** | Feature branch (`feat/...`) | Open Pull Request | Protected `main` branch |
| **Unity Catalog target** | `dev.<personal_schema>` (e.g., `dev.analytics_alice_gold`) | `test.ci_pr_<num>` (ephemeral per PR) | `prod.<layer>` (e.g., `prod.gold`) |
| **Identity / Auth** | Individual human (**OAuth U2M**) | Dedicated Test **Service Principal** (**OAuth M2M**) | Dedicated Prod **Service Principal** (**OAuth M2M**) |
| **SQL Warehouse** | Serverless `2X-Small` / `X-Small` (5m auto-stop) | Serverless `X-Small` / `Small` (auto-stop) | Sized Serverless or Pro Warehouse |
| **Data volume** | Sampled (recent days via `target.name`) + `--defer` | Modified slice (`state:modified+`) + `--defer` | Full history |
| **Who can write?** | Only that developer inside their schema | CI runner only (wiped after PR merges/closes) | Production job runner **only** |

*(Some regulated teams add a fourth `staging` / `qa` environment mirroring `prod` before final promotion, usually running full builds nightly on release candidates.)*

## Choosing a Databricks Workspace Topology

With **Unity Catalog**, you have one regional metastore governing catalogs across workspaces, giving you two clean isolation architectures:

### Option A: Single Workspace + Catalog Isolation (Small/Mid Teams)

- Run `dev`, `test`/`ci`, and `prod` inside one Databricks workspace, separated strictly by Unity Catalog catalogs (`dev`, `test`, `prod`).
- Simplest to administer, lowest networking overhead, and easy to manage with one SQL Warehouse policy.

### Option B: Separate Workspaces + Catalog Bindings (Enterprise / Regulated)

- Deploy separate **`DEV`** and **`PROD`** Databricks workspaces sharing the same regional Unity Catalog metastore.
- Apply **Unity Catalog workspace bindings** so `prod` catalogs are bound exclusively to the `PROD` workspace (or read-only in `DEV` for safe `--defer` comparisons).
- Switch workspace `host` and `http_path` per environment inside `profiles.yml` (or **the dbt platform** environment settings) using `env_var()`.

> [!Important]
> **Separate catalogs before adding more workspaces**: Unity Catalog enforces data isolation cleanly at the **catalog** boundary. Most teams start with catalog-level separation inside shared workspaces and add dedicated `PROD` workspaces only when network, billing, or compliance boundaries require it.

## Least-Privilege Unity Catalog Permission Matrix

Following official dbt and Unity Catalog best practices, keep human developers strictly read-only (or blocked) in `prod` and separate the CI Service Principal from the Production Service Principal:

| Principal | Bronze Sources (`SELECT`) | `dev` Catalog | `test` / `ci` Catalog | `prod` Catalog |
| :--- | :--- | :--- | :--- | :--- |
| **Developers** | `SELECT` | `SELECT` & `MODIFY` (own schema) | None | `SELECT` (for debugging/`--defer`) or None |
| **Test / CI Service Principal** | `SELECT` | None | `SELECT` & `MODIFY` | `SELECT` (if using `--defer` against prod) or None |
| **Prod Service Principal** | `SELECT` | None | None | `SELECT` & `MODIFY` |
| **BI Dashboards / Analysts** | None | None | None | `SELECT` on **Gold** schemas only |

Remember that every table-level grant requires parent **`USE CATALOG`** and **`USE SCHEMA`** grants to take effect in Unity Catalog.

## Keeping Your dbt Code Identical Across Environments

Your `.sql` models should never be copied per environment. Four mechanisms route one codebase cleanly across `dev`, `ci`, and `prod`:

1. **Environment-aware `profiles.yml`**: Separate `dev`, `ci`, and `prod` outputs using `env_var()` for `host`, `http_path`, and OAuth M2M secrets.
2. **Naming macros**: Override `generate_database_name` and `generate_schema_name` so `target.name == 'prod'` writes clean `prod.gold`, while non-prod targets prefix schemas (`dev.analytics_alice_gold`, `test.ci_pr_142_gold`).
3. **Lightweight dev sampling**: Gate date filters on `target.name in ['dev', 'ci']` so local builds scan 3 days instead of 3 years, while keeping core business logic identical.
4. **Source catalog switching**: Parameterize `_sources.yml` `database:` with `target.name` (or keep read-only `prod_bronze` accessible across environments when PII rules allow).

## Git Branching and Promotion Flow (Trunk-Based Development)

A trunk-based workflow keeps `main` always deployable and prevents long-lived diverging branches:

```text
1. Developer branches from `main` (e.g., feat/add-discount-col)
        |
        v
2. Develop locally in `dev` (`dbt build --select state:modified+ --defer --state ./prod_artifacts`)
        |
        v
3. Open Pull Request --> Slim CI runs against `test.ci_pr_<num>` using Test Service Principal
        |
        v
4. Peer review + CI green --> Merge to `main` (cleanup job drops `test.ci_pr_<num>`)
        |
        v
5. CD / Production Job runs on `prod` using Prod Service Principal + saves new `manifest.json`
```

### Deploying Jobs as Code With Databricks Asset Bundles

If you orchestrate dbt natively inside **Databricks Lakeflow Jobs**, store your job definitions inside **`databricks.yml`** (**Databricks Asset Bundles / DABs**). DABs promote the exact same job YAML across `dev` and `prod` targets automatically, injecting each environment's catalog, warehouse ID, and `run_as` Service Principal.

## Zero-Copy Dev and CI Speedups (`--defer` and `dbt clone`)

Cloning terabytes of production data into `dev` and `test` catalogs wastes cloud storage and stalls CI runners. Use two built-in dbt workflows instead:

- **`--defer --state ./prod_artifacts`**: Unchanged upstream `ref()` models resolve read-only straight to `prod` tables (requires `SELECT` access on `prod` for the developer or CI Service Principal).
- **`dbt clone --state ./prod_artifacts`**: Executes Delta **shallow clones** (metadata-only pointers, zero duplicated data files) into `dev` or `test`, letting developers test destructive edits or `MERGE INTO` changes safely against realistic prod-shaped tables.

```bash
# Refresh a local dev table as a zero-copy shallow clone of prod
dbt clone --select fct_orders --state ./prod_artifacts --target dev

# Test PR changes against prod upstream tables without rebuilding them
dbt build --select state:modified+ --defer --state ./prod_artifacts --target ci
```

## Cleaning Up Ephemeral CI Schemas

Every PR creates a schema such as `test.ci_pr_142`. Without cleanup, CI catalogs accumulate hundreds of stale schemas over a few months. Schedule a GitHub Action on PR close (or a nightly `dbt run-operation drop_old_ci_schemas`) to drop schemas older than 7 days automatically.

## Common Environment Mistakes

| Mistake | Risk / Symptom | Fix |
| :--- | :--- | :--- |
| Developers sharing one `dev.shared` schema | Alice overwrites Bob's table mid-test | Give each developer a personal schema (`analytics_<user>`) |
| Developers holding `MODIFY` on `prod` | Accidental `--target prod` overwrites Gold tables | Revoke human write access; use Prod Service Principal only |
| One Service Principal shared by CI and Prod | Buggy PR code gains write permissions to `prod` | Use separate Test SP and Prod SP with distinct grants |
| Hardcoding `prod` inside `_sources.yml` or model SQL | CI/dev fails or leaks prod writes | Use `ref()`, `source()`, and `generate_*_name` guards |
| Changing business logic inside `if target.name == 'dev'` | Bugs pass CI and break in production | Restrict `target.name` logic to routing and row sampling |
| Leaving PR schemas alive forever | Hundreds of zombie schemas clutter Unity Catalog | Drop PR schemas on PR close or via nightly `run-operation` |

## Key Takeaways

- **Isolate `dev`, `test`/`ci`, and `prod` cleanly**: Pair distinct Unity Catalog catalogs/schemas, separate identities (OAuth U2M for humans, separate OAuth M2M Service Principals for CI and Prod), and right-sized SQL Warehouses.
- **Enforce least privilege in Unity Catalog**: Developers and BI users never receive `MODIFY` on `prod`; CI writes strictly to `test`, and Prod writes strictly to `prod`.
- **Keep one codebase across environments**: Combine `profiles.yml` targets, `generate_database_name` / `generate_schema_name` guards, and `env_var()` (plus `databricks.yml` Asset Bundles for Lakeflow Jobs).
- **Avoid duplicating production storage**: Use `--defer --state` and `dbt clone` (Delta shallow clones) so `dev` and `ci` stay fast, realistic, and cheap.
- **Clean up automatically**: Drop ephemeral `ci_pr_*` schemas when PRs close or on a nightly schedule via `dbt run-operation`.

> [!Tip]
> **Make `--target prod` impossible to trigger by accident**: Set `target: dev` as the default in local `~/.dbt/profiles.yml`, omit production credentials from developer laptops entirely, and restrict `prod` OAuth M2M secrets strictly to your protected `main` branch deployment runner.
