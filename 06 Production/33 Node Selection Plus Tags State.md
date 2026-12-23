# Node Selection: +, @, Tags, Selectors, and State

Running `dbt build` on an entire project of hundreds or thousands of models works during initial setup, yet burns unnecessary Databricks DBUs and slows down every pull request and scheduled job. **Node selection** (`--select` / `-s`, `--exclude`, `selectors.yml`, and `state:`) lets you slice the exact portion of the DAG you need, from a single model to only the nodes modified in a pull request.

*(Reminder: Always use `--select` or `-s`; the legacy `--models` / `-m` flag raises an error in **dbt v2**.)*

## Graph Operators: `+` and `@`

Graph operators walk upstream (parents) and downstream (children) from any matched node in your DAG:

| Syntax | Selects | Common Scenario |
| :--- | :--- | :--- |
| `fct_orders` | Exactly `fct_orders` (plus attached tests in `build`/`test`) | Rebuilding one finished model |
| **`+fct_orders`** | `fct_orders` and **all upstream** ancestors | Ensuring fresh inputs before rebuilding a mart |
| **`stg_orders+`** | `stg_orders` and **all downstream** descendants | Propagating a staging bug fix everywhere it flows |
| **`+int_orders+`** | **All ancestors, the node, and all descendants** | Full end-to-end blast-radius check |
| **`1+int_orders+2`** | Up to **1** layer upstream and **2** layers downstream | Bounding large DAG rebuilds safely |
| **`@int_orders`** | Node, **all descendants**, and **all ancestors of those descendants** | CI runs where downstream joins need every sibling parent built |

### Visual Difference: `+model+` vs `@model`

```text
stg_orders     stg_payments
     \              /
      v            v
        fct_orders
```

- `--select stg_orders+` builds: `stg_orders`, `fct_orders` (misses `stg_payments`!)
- `--select @stg_orders` builds: `stg_orders`, `fct_orders`, **and `stg_payments`** (every dependency needed so `fct_orders` succeeds inside an empty CI schema).

## Combining Selectors: Union, Intersection, and Exclude

- **Space = Union (OR)**: `--select tag:finance tag:marketing` selects nodes matching *either* tag.
- **Comma = Intersection (AND)**: `--select path:models/marts,tag:hourly` selects nodes matching *both* criteria.
- **`--exclude`**: Removes matching nodes after selection (great for skipping slow models or Python ML models during quick SQL runs).

```bash
# Always preview what a complex selector matches before building in Databricks
dbt ls --select path:models/marts,tag:daily --exclude config.language:python
```

### Most-Used Selector Methods

| Method | Selects By | Example |
| :--- | :--- | :--- |
| `path:` | File or folder path | `--select path:models/marts/finance` |
| `tag:` | Tags configured in YAML / `dbt_project.yml` / SQL | `--select tag:hourly` |
| `source:` | Declared raw Bronze sources | `--select source:raw_stripe+` |
| `exposure:` | Registered downstream dashboards/ML/apps | `--select +exposure:executive_revenue_dashboard` |
| `resource_type:` | `model`, `seed`, `snapshot`, `test`, `source`, `function` | `--select resource_type:snapshot` |
| `test_type:` | `unit`, `data`, `generic`, `singular` | `--select test_type:unit` |
| `config.<key>:` | Resolved config value | `--select config.materialized:incremental` |
| `result:` | Previous invocation status (`error`, `fail`, `warn`, `skip`) | `--select result:error+ --state ./target` |
| `source_status:` | Freshness status vs prior `sources.json` | `--select source_status:fresher+ --state ./prev` |
| **`state:`** | Comparison against a reference `manifest.json` | `--select state:modified+ --state ./prod_artifacts` |

## Organizing Pipelines With `tags`

Because **`tags` are additive lists**, a model inherits tags from `dbt_project.yml`, its YAML `config:` block, and its `.sql` `{{ config() }}` block simultaneously. Assign tags around **cadence** (`hourly`, `daily`, `weekly`), **domain** (`finance`, `marketing`), or **sensitivity** (`pii`, `exec_critical`).

```yaml
# dbt_project.yml
models:
  my_databricks_project:
    marts:
      finance:
        +tags: ["finance", "daily"]
```

```bash
# Run only finance models tagged daily (plus their upstream staging deps)
dbt build --select +tag:finance,tag:daily
```

> [!Important]
> **Changing `tags` or `meta` does NOT trigger `state:modified`**: dbt treats `tags` and `meta` as metadata-only fields at both model and column level. Adding a tag will not force a table rebuild inside state-based Slim CI.

## Reusable `selectors.yml`

Instead of repeating long `--select ... --exclude ...` strings inside GitHub Actions, Lakeflow Jobs, and Airflow DAGs, commit named definitions inside **`selectors.yml`** at your project root:

```yaml
# selectors.yml
selectors:
  - name: nightly_gold_build
    description: "All daily marts plus upstream deps, excluding slow ML models."
    definition:
      union:
        - method: tag
          value: daily
          parents: true
        - exclude:
            - method: config.language
              value: python

  - name: slim_ci
    description: "PR check: modified nodes and descendants, deferring unchanged upstream."
    definition:
      method: state
      value: modified
      children: true
```

Invoke them with `--selector`:

```bash
dbt build --selector nightly_gold_build --target prod
dbt build --selector slim_ci --defer --state ./prod_artifacts --target ci
```

## Local State Selection (`state:modified`, `--defer`, and `dbt clone`)

Comparing your current project against a saved production **`manifest.json`** (passed via `--state path/to/artifacts`) powers **Slim CI** and cheap local development:

- **`state:modified`** (and **`state:modified+`**): Selects only nodes whose code, configs, contracts, macros, or persisted descriptions changed relative to `--state`.
- **`state:new`**: Selects brand-new models and newly added tests on existing models.
- **`--defer`**: Resolves any *unselected* upstream `ref()` straight to the production catalog/schema recorded in `--state`, so CI never rebuilds untouched staging tables.
- **`--favor-state`**: Prefers production `--state` tables over stale copies sitting in your personal dev schema.
- **`dbt clone --state ./prod_artifacts`**: Creates zero-copy Delta shallow clones of production tables into your dev/CI schema for fast testing without duplicating storage.

```bash
# Classic Slim CI command on Databricks
dbt build \
  --select state:modified+ \
  --defer \
  --state ./prod_artifacts \
  --target ci \
  --fail-fast
```

### Fine-Grained `state:modified` Subselectors

When full `state:modified` is too broad (for example, skipping comment-only description edits), target exact change categories:

| Subselector | What Triggers It |
| :--- | :--- |
| **`state:modified.body`** | SQL query body or seed CSV value edits |
| **`state:modified.configs`** | Config changes (excluding `database`, `schema`, `alias`, `tags`, `meta`) |
| **`state:modified.relation`** | Changes to `database`, `schema`, or `alias` |
| **`state:modified.persisted_descriptions`** | Relation/column `description` edits when `persist_docs` is enabled |
| **`state:modified.macros`** | Edits to upstream macros called directly or indirectly |
| **`state:modified.contract`** | Column `name` or `data_type` contract changes |

*(Known edge case to watch in dbt v2.0.20: YAML-only argument or return-type edits on dbt `functions/` UDFs can escape `state:modified` if the SQL body is unchanged; pair CI with a quick check on changed function YAML files until patched.)*

## dbt State (Automated Model-Level Skipping, GA Sept 2026)

Classic `state:modified` compares **code** against a static saved manifest. **dbt State** (formerly *state-aware orchestration*, generally available since September 2026) goes further: it compares **both compiled logic and live warehouse metadata** at runtime across **dbt v1, dbt v2, the dbt platform, and external orchestrators** (Airflow, Dagster, GitHub Actions) on Databricks, Snowflake, BigQuery, and Redshift.

For each model, dbt State automatically picks **build**, **skip**, **clone**, or **defer**—cutting average warehouse compute by roughly 15% to 30% according to dbt Labs. Tune rebuild frequency with **`lag_tolerance`** (defaults to **`45m`**):

```yaml
# dbt_project.yml
models:
  my_databricks_project:
    marts:
      +state:
        lag_tolerance: "{{ '15m' if target.name == 'prod' else '4h' }}"
```

## Common Selection Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Using `--models` / `-m` on dbt v2 | Hard CLI error | Standardize on `--select` / `-s` |
| Mixing up spaces (OR) and commas (AND) | Accidentally selects entire warehouse instead of intersection | Use commas for AND (`tag:a,tag:b`), spaces for OR |
| Running `state:modified+` without `--defer` in fresh CI schema | Missing upstream table errors | Pair with `--defer --state ./prod_artifacts` |
| Overwriting `--state` manifest before reading it | Compares project against itself (0 modified nodes) | Store baseline `prod` artifacts in a separate folder from `./target` |
| Expecting `tags:` edits to trigger CI builds | `state:modified` returns empty | Remember `tags`/`meta` are metadata-only |

## Key Takeaways

- **Master graph operators**: `+node` grabs ancestors, `node+` grabs descendants, `1+node+2` bounds depth, and `@node` pulls descendants *plus* all sibling ancestors required to build them.
- **Use spaces for OR, commas for AND, and always verify with `dbt ls`**: Preview exact selected nodes before running destructive or large production jobs.
- **Version-control complex selections in `selectors.yml`**: Share clean named selectors across GitHub Actions, Airflow, Dagster, and Lakeflow Jobs instead of duplicating brittle CLI strings.
- **Combine `state:modified+`, `--defer`, and `--state` for Slim CI**: Compare against a baseline production `manifest.json` so PR checks build only what changed (using subselectors like `.body` or `.contract` when needed).
- **Consider `dbt State` for ongoing compute savings**: Beyond PR checks, dbt State evaluates both code diffs and live Databricks data freshness (default `lag_tolerance: 45m`) to skip or reuse unchanged SQL models automatically.

> [!Tip]
> **Save `manifest.json` safely in a separate directory before running `dbt build`**: If `--state` points to `./target`, dbt overwrites the baseline manifest mid-run. Always copy production's `manifest.json` into a dedicated folder such as `./prod_artifacts` first.
