# Model Versions, Groups, Access, and dbt Mesh

When a single dbt project grows to hundreds of models owned by multiple teams, shared tables begin behaving like **APIs**: producers need freedom to refactor logic, while consumers depend on stable schemas that do not break without warning. dbt enforces those team boundaries using four governance features that work together: **groups**, **access modifiers**, **model contracts**, and **model versions**, culminating in multi-project **dbt Mesh**.

*(Note: Governance features apply strictly to **models**—not sources, seeds, or snapshots—because raw and historical objects change shape differently over time. Do not adopt strict governance too early while schemas are still changing daily.)*

## The Four Governance Pillars

| Pillar | What It Solves | Key Config |
| :--- | :--- | :--- |
| **Groups** | Declares clear team ownership around subsets of models | `groups:` + `group: finance` |
| **Access modifiers** | Controls who is allowed to `ref()` a model | `access: private \| protected \| public` |
| **Model contracts** | Guarantees exact column names, types, and DDL constraints | `contract: { enforced: true }` |
| **Model versions** | Manages breaking schema changes gracefully with deprecation dates | `versions:` + `latest_version:` + `deprecation_date:` |

## 1. Groups: Defining Ownership Boundaries

A **group** assigns a clear owner to a cohesive slice of your DAG. Define groups in YAML (for example, `models/_groups.yml`):

```yaml
# models/_groups.yml
version: 2

groups:
  - name: finance
    owner:
      name: "Finance Analytics Team"
      email: finance-analytics@company.com
  - name: marketing
    owner:
      name: "Growth Analytics Team"
      email: growth-analytics@company.com
```

Assign models to groups in `dbt_project.yml` (or override per model in YAML/SQL):

```yaml
# dbt_project.yml
models:
  my_databricks_project:
    marts:
      finance:
        +group: finance
      marketing:
        +group: marketing
```

Two rules apply: **each model belongs to exactly one group**, and **groups cannot be nested**.

## 2. Access Modifiers: Controlling Who Can `ref()` What

Without access controls, another team's dashboard can secretly `ref()` your messy internal `int_temp_orders` helper model—turning every future refactor into a breaking incident. Access modifiers enforce clean API boundaries at parse time:

| Access Level | Same Group Can `ref()`? | Other Groups in Same Project Can `ref()`? | External Projects (Mesh) Can `ref()`? | Typical Layer |
| :--- | :--- | :--- | :--- | :--- |
| **`private`** | Yes | **No** (parse error) | **No** | Staging (`stg_*`), internal `int_*` helpers |
| **`protected`** *(default)* | Yes | Yes | **No** | Internal shared marts within one project |
| **`public`** | Yes | Yes | **Yes** | Curated, contracted Gold APIs shared across teams |

```yaml
# models/marts/finance/_finance__models.yml
version: 2

models:
  - name: int_order_payments__pivoted
    config:
      group: finance
      access: private     # Blocked outside the finance group

  - name: fct_orders
    config:
      group: finance
      access: public      # Safe API exposed to other groups and projects
      contract:
        enforced: true
```

If a model inside `marketing` attempts `{{ ref('int_order_payments__pivoted') }}`, dbt rejects it immediately during parsing—forcing teams to consume the stable, tested `public` interface instead.

## 3. Model Versions: Zero-Surprise Breaking Changes

*Quick disambiguation:* dbt uses the word "version" in three unrelated places: **model versions** (API lifecycle), `dbt_project.yml` `version:` (project metadata), and YAML `version: 2` (property-file schema format).

When a `public`, contracted model requires a breaking change (such as renaming `total_price` to `net_revenue_usd` or changing its grain), **model versions** let `v1` and `v2` run side by side while downstream teams migrate on a schedule.

### File Naming Convention

Store separate versioned SQL files side by side using `_v1` / `_v2` suffixes (or specify custom paths with `defined_in:`):

```text
models/marts/finance/
  fct_orders_v1.sql
  fct_orders_v2.sql
  _finance__models.yml
```

### YAML Definition With Column Inheritance and Deprecation Date

```yaml
# models/marts/finance/_finance__models.yml
version: 2

models:
  - name: fct_orders
    latest_version: 2
    config:
      group: finance
      access: public
      contract:
        enforced: true
    columns:
      - name: order_id
        data_type: string
      - name: customer_id
        data_type: string
      - name: order_date
        data_type: date
      - name: total_price
        data_type: decimal(18,2)
      - name: net_revenue_usd
        data_type: decimal(18,2)

    versions:
      - v: 1
        deprecation_date: "2027-03-01"
        columns:
          - include: all
            exclude: [net_revenue_usd]

      - v: 2
        columns:
          - include: all
            exclude: [total_price]
```

### How Downstream Consumers Reference Versions

```sql
-- Pinned to legacy v1 (receives deprecation warning until migration completes)
SELECT order_id, total_price FROM {{ ref('fct_orders', v=1) }}

-- Explicitly pinned to new v2
SELECT order_id, net_revenue_usd FROM {{ ref('fct_orders', v=2) }}

-- Unpinned ref() always resolves to latest_version (v2 above)
SELECT order_id, net_revenue_usd FROM {{ ref('fct_orders') }}
```

### Recommended Breaking-Change Rollout Sequence

1. **Pre-release `v2`**: Add `fct_orders_v2.sql` and `v: 2` while keeping **`latest_version: 1`**. Existing unpinned consumers stay safe.
2. **Migrate opt-in consumers**: Ask downstream teams to test and switch to `ref('fct_orders', v=2)`.
3. **Flip `latest_version: 2`** and add `deprecation_date` on `v: 1` (emits clear warnings for anyone still pinned to `v=1`).
4. **Retire `v1`**: Remove `fct_orders_v1.sql` once the deprecation date passes and no downstream references remain.

> [!Important]
> **Preserve `node.version` in custom alias macros on Databricks**: By default, dbt creates separate Unity Catalog tables (`prod.gold.fct_orders_v1` and `prod.gold.fct_orders_v2`). If you override `generate_alias_name`, keep the `elif node.version:` branch so versioned tables do not overwrite one another.

## 4. dbt Mesh: Scaling Beyond One Monolith Project

Once a single dbt project accumulates hundreds of models across independent business domains, teams often split it into **multiple domain-owned projects** connected via **dbt Mesh**.

```text
Project: core_finance (Git repo A)          Project: growth_marketing (Git repo B)
  [private] stg_stripe__charges               [private] stg_ga4__sessions
  [private] int_order_payments                          |
  [public]  fct_orders (v2, contracted)  <---- ref('core_finance', 'fct_orders', v=2)
                                                        v
                                              [public] fct_campaign_roi
```

### Wiring Cross-Project Dependencies (`dependencies.yml`)

Declare upstream projects alongside packages inside **`dependencies.yml`**:

```yaml
# dependencies.yml (inside growth_marketing project)
packages:
  - package: dbt-labs/dbt_utils
    version: [">=1.4.0", "<2.0.0"]

projects:
  - name: core_finance   # Must match `name:` inside core_finance/dbt_project.yml
```

Downstream models reference the upstream `public` model using two-argument `ref()`:

```sql
SELECT
    o.order_id,
    o.net_revenue_usd
FROM {{ ref('core_finance', 'fct_orders', v=2) }} AS o
```

### Monorepo vs Platform dbt Mesh vs Self-Hosted `dbt-loom`

| Architecture | Engine Support | Best For | Key Tradeoff |
| :--- | :--- | :--- | :--- |
| **Single project (groups + access)** | dbt v1 & v2 | Teams under ~300 to 500 models | Simplest ops; prepares clean group boundaries before splitting |
| **Native dbt Mesh** (`dependencies.yml`) | dbt v1 & v2 | Enterprises on **the dbt platform** (Enterprise+) | Turnkey cross-project `ref()`, unified catalog, contracts, and metadata APIs |
| **Self-hosted `dbt-loom`** | **dbt v1 only** | Self-hosted v1 teams reading upstream `manifest.json` (e.g., from UC Volumes) | Free on v1, but incompatible with dbt v2 (`get_nodes` hook blocked) |

> [!Tip]
> **Practice Mesh inside a monorepo first**: Introduce `groups`, `access: private`, `public` interfaces, and enforced contracts inside *one* repository before splitting Git repos. Clean group boundaries become effortless split seams later—without premature multi-repo CI/CD overhead.

## Common Governance Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Adopting `versions` + `contracts` on churning staging models | Heavy PR friction and painful rollbacks | Limit strict governance to stable, shared Gold marts |
| Marking everything `public` | Zero encapsulation; every internal rename breaks neighbors | Default internal models to `private` inside their group |
| Dropping `v1` immediately after creating `v2` | Downstream dashboards break overnight | Set `deprecation_date` and give teams a migration window |
| Custom `generate_alias_name` ignoring `node.version` | `v1` and `v2` collide on the same Delta table | Include `node.version` suffix in alias macro |
| Treating dbt Mesh as pure technology | Cross-team stalemates despite separate repos | Assign clear domain ownership, SLAs, linting, and review culture |

## Key Takeaways

- **Governance treats shared models like APIs**: Combine **groups** (ownership), **access modifiers** (`private` / `protected` / `public`), **contracts** (schema guarantees), and **versions** (graceful breaking changes).
- **Lock down internal layers**: Assign one non-nested group per model, keep `stg_*` and `int_*` **`private`**, and promote only curated Gold tables to **`public`**.
- **Roll out breaking changes safely with versions**: Keep `latest_version: 1` while teams test `v=2`, flip `latest_version: 2` with a `deprecation_date` on `v1`, and preserve `node.version` inside custom alias macros.
- **Split repos only when pain justifies it**: Start with groups + access in a monorepo; graduate to **dbt Mesh** (`dependencies.yml` + two-argument `ref()`) on **the dbt platform** when separate domain teams need independent deployments (or `dbt-loom` on self-hosted dbt v1 only).

> [!Tip]
> **Audit `public` models like external products**: Every model marked `access: public` should carry a clear description (synced via `persist_docs`), primary-key `unique` + `not_null` tests, an enforced `contract`, and a named owning `group` before other teams take a dependency on it.
