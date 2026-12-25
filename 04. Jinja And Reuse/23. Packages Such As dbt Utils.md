# Packages Such as dbt_utils

A **dbt package** is an external library of pre-built macros, generic data tests, checks, or models installed straight into your project's `dbt_packages/` folder. Instead of writing surrogate-key hashing, composite-key tests, date spines, or project-governance checks from scratch, you declare trusted packages in `packages.yml` and run `dbt deps`.

## Installing and Locking Packages (`packages.yml` and `package-lock.yml`)

Create `packages.yml` at the root of your project (next to `dbt_project.yml`) and specify version ranges so upgrades stay predictable:

```yaml
# packages.yml
packages:
  # Core utility macros and tests (v1 & v2 compatible)
  - package: dbt-labs/dbt_utils
    version: [">=1.4.0", "<2.0.0"]

  # Maintained fork of dbt-expectations (brings in dbt-date automatically)
  - package: metaplane/dbt_expectations
    version: [">=0.10.0", "<0.11.0"]

  # YAML/SQL scaffolding macros for dev productivity
  - package: dbt-labs/codegen
    version: [">=0.13.0", "<1.0.0"]

  # Best-practice rules (use >=2.0.0 on dbt v2; cap <2.0.0 on dbt v1!)
  - package: dbt-labs/dbt_project_evaluator
    version: [">=2.0.0", "<3.0.0"]
```

Run `dbt deps` to download every dependency (plus transitive dependencies) into `dbt_packages/` and generate **`package-lock.yml`**:

```bash
# Install packages and create/update package-lock.yml
dbt deps

# Remove target/ and dbt_packages/ for a clean reinstall
dbt clean && dbt deps
```

- **Commit `packages.yml` and `package-lock.yml`** to Git so every developer and CI runner gets identical exact versions.
- **Gitignore `dbt_packages/`** so third-party source code never bloats your repository.

### Other Package Sources

Beyond the official **dbt Package Hub**, `packages.yml` can pull private internal macro libraries or local directories:

```yaml
packages:
  # Internal company package pinned to a Git tag or commit SHA
  - git: "https://github.com/my-org/internal-dbt-macros.git"
    revision: "v1.3.0"

  # Local directory (useful while developing a shared package)
  - local: ../shared_dbt_macros
```

For private Git repos in CI/CD, interpolate a token via `env_var()` rather than hardcoding secrets.

## Essential Packages Worth Knowing (Late 2026)

| Package | Maintainer / Status | What It Gives You | dbt v2 Notes |
| :--- | :--- | :--- | :--- |
| **`dbt-labs/dbt_utils`** | Official (`1.4.2` latest) | Surrogate keys, `date_spine`, `union_relations`, composite-key & range tests | **Compatible** (`>=1.3.0, <3.0.0`) |
| **`metaplane/dbt_expectations`** | Maintained fork (replaced archived `calogica/dbt_expectations`) | 50+ Great Expectations-style tests (regex, row counts, outliers, shapes) | Compatible on Hub; Spark/Databricks support varies by test (verify SQL) |
| **`dbt-labs/codegen`** | Official | Generates `_sources.yml`, model YAML, and `stg_` base SQL | Dev-time scaffolding only |
| **`dbt-labs/dbt_project_evaluator`** | Official (`2.0.x` on v2; `1.x` on v1) | 28 best-practice rules (modeling, testing, docs, naming, performance, governance) | **Major upgrade in v2**: runs locally as native `dbt check` (no warehouse cost!) |
| **`dbt-labs/dbt_date`** | Pulled in by `dbt_expectations` | Fiscal calendars and timezone-aware date macros | Requires `vars: { 'dbt_date:time_zone': 'UTC' }` |

> [!Important]
> **Watch `calogica/dbt_expectations` vs `metaplane/dbt_expectations`**: Active maintenance moved from `calogica/dbt_expectations` to **`metaplane/dbt_expectations`**. New projects should install `metaplane/dbt_expectations` and set `'dbt_date:time_zone'` in `dbt_project.yml`.

## Most-Used `dbt_utils` Macros and Tests on Databricks

Always qualify package calls with the package namespace (`dbt_utils.<name>`) so you never collide with project macros.

### 1. `generate_surrogate_key` (Deterministic Hashed Keys)

Creates a consistent MD5 surrogate key across composite columns (handling `NULL`s safely so `('a', NULL)` and `(NULL, 'a')` never collide):

```sql
SELECT
    {{ dbt_utils.generate_surrogate_key(['order_id', 'line_item_id']) }} AS order_item_sk,
    order_id,
    line_item_id,
    quantity
FROM {{ ref('stg_app__order_items') }}
```

### 2. `date_spine` (Generating a Clean Date Dimension)

Builds a continuous calendar table with zero gaps (essential for `dim_date` and time-series dashboards):

```sql
-- models/marts/core/dim_date.sql
{{ dbt_utils.date_spine(
    datepart="day",
    start_date="CAST('2020-01-01' AS DATE)",
    end_date="CAST('2030-12-31' AS DATE)"
) }}
```

### 3. `union_relations` (Stacking Multi-Region or Sharded Tables)

Safely unions multiple tables even when one table is missing a column (automatically fills `NULL`s and adds a `_dbt_source_relation` provenance column):

```sql
{{ dbt_utils.union_relations(
    relations=[
        ref('stg_orders_us'),
        ref('stg_orders_eu'),
        ref('stg_orders_apac')
    ]
) }}
```

### 4. High-Value `dbt_utils` Generic Tests (Modern `arguments:` Syntax)

```yaml
# models/marts/finance/_finance__models.yml
version: 2

models:
  - name: fct_order_items
    data_tests:
      - dbt_utils.unique_combination_of_columns:
          arguments:
            combination_of_columns:
              - order_id
              - line_item_id

      - dbt_utils.expression_is_true:
          arguments:
            expression: "net_amount_usd <= gross_amount_usd"

    columns:
      - name: discount_pct
        data_tests:
          - dbt_utils.accepted_range:
              arguments:
                min_value: 0
                max_value: 100
                inclusive: true
```

*(Note on `dbt_utils` 1.4+ bug fixes: `equal_rowcount` and `fewer_rows_than` fixed edge cases around `NULL` group keys, disjoint groups, and empty tables, so upgrading can surface real pre-existing mismatches that old versions missed.)*

### 5. `dbt_utils.star` (Use With Caution)

`{{ dbt_utils.star(from=ref('stg_orders'), except=['_fivetran_synced']) }}` expands every column except listed exclusions. It is handy inside staging or intermediate queries, yet avoid it inside contracted Gold marts where explicit column lists protect downstream schemas.

## `dbt_project_evaluator` v2: Zero-Compute Governance Checks

On **dbt v1**, `dbt_project_evaluator` 1.x built diagnostic models inside your warehouse. On **dbt v2**, **`dbt_project_evaluator` 2.0+** runs all 28 rules as **native `dbt check` queries over the local dbt Information Schema**:

- Zero Databricks credentials or DBU compute cost required
- Runs locally in seconds (roughly 15 seconds for ~1,900 models)
- Executes automatically before `dbt build` (advisory `severity: warn` by default)
- Supports `--select state:modified` so CI checks only what a pull request changed

```bash
# Run all best-practice checks locally with zero warehouse spend (dbt v2)
dbt check

# Check only models modified in the current PR
dbt check --select state:modified --state ./prod_artifacts
```

## Managing Package Compatibility With dbt v2

Before upgrading your project to **dbt v2**, audit every package in `packages.yml`:

- Check each package's **`require-dbt-version`** range on the dbt Package Hub. Packages that exclude `2.0.0` emit warnings today and will fail in future releases.
- Watch for version-major splits such as `dbt_project_evaluator` (`<2.0.0` for dbt v1 vs `>=2.0.0` for dbt v2).
- Never copy `dbt_utils` YAML examples from pre-1.10 blog posts blindly: wrap all test inputs inside **`arguments:`** and keep execution flags under **`config:`**.

> [!Tip]
> **Pin ranges, lock exact versions, and audit before adding**: Every package you add expands compile scope and dependency updates. Prefer well-maintained packages with active v2 compatibility, pin minor-safe ranges in `packages.yml`, commit `package-lock.yml`, and avoid installing heavy packages just for a single three-line macro.

## Common Package Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Running `dbt build` without `dbt deps` on fresh CI runner | `Compilation Error: macro 'dbt_utils.X' not found` | Add `dbt deps` step before `compile`/`build` |
| Installing `dbt_project_evaluator` 2.x on dbt v1 | Parse or compatibility failure | Cap `version: [">=1.0.0", "<2.0.0"]` on v1 |
| Installing `metaplane/dbt_expectations` without timezone var | Compile error in recency tests | Add `vars: { 'dbt_date:time_zone': 'UTC' }` to `dbt_project.yml` |
| Omitting `arguments:` on package tests in dbt v2 | Parse error | Nest test inputs under `arguments:` |
| Using unpinned `git:` branch (`revision: main`) | Surprise breaking builds overnight | Pin to a semantic version tag or commit SHA |

## Key Takeaways

- **Packages prevent reinventing common SQL**: Declare trusted libraries in `packages.yml`, run `dbt deps`, commit `package-lock.yml`, and gitignore `dbt_packages/`.
- **`dbt-labs/dbt_utils` is the standard baseline**: Use it for `generate_surrogate_key`, `date_spine`, `union_relations`, `unique_combination_of_columns`, `expression_is_true`, and `accepted_range`.
- **Prefer maintained, v2-compatible releases**: Use `metaplane/dbt_expectations` (not legacy `calogica`), check `require-dbt-version` on dbt Hub, and nest package test parameters under `arguments:`.
- **Enforce architecture cheaply with `dbt_project_evaluator` 2.0**: On dbt v2, 28 best-practice checks run locally via `dbt check` with zero Databricks compute cost.
- **Pin Git revisions and stay lean**: Only add packages that pay for their maintenance overhead, and never leave internal Git packages floating on `main`.

> [!Tip]
> **Remember `dbt deps` in CI/CD and Docker images**: Because `dbt_packages/` is gitignored, bake `dbt deps` into your runner setup (or cache it keyed on the hash of `package-lock.yml`) so builds stay reproducible and fast.
