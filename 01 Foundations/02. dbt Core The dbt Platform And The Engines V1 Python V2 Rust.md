# dbt Core, the dbt Platform, and the Engines (v1 Python vs v2 Rust)

Understanding dbt in 2026 requires separating three distinct concepts: the *authoring layer* (the SQL, YAML, and Jinja files you write), the *execution engine* (the compiler that parses and runs those files), and the *platform* (the managed infrastructure wrapped around the engine). Most confusion around dbt naming comes from major 2025 and 2026 releases that replaced the Python runtime with a Rust engine, merged dbt Labs with Fivetran, and reshaped product names.

## The Three-Layer Mental Model

Every dbt deployment consists of three layers, regardless of whether you run on a laptop or inside an enterprise cloud account:

- **Authoring layer**: Your Git repository containing `dbt_project.yml`, SQL models, Jinja macros, YAML tests, and documentation. This layer stays largely the same across engines and hosting models.
- **Engine**: The local or server-side runtime that parses metadata, builds the DAG, compiles SQL, and submits queries to your warehouse (for example, Databricks, Snowflake, BigQuery, Redshift, or DuckDB). Today, two engine generations exist: **dbt v1 (Python)** and **dbt v2 (Rust)**.
- **Platform / Orchestrator**: Everything surrounding the engine in production, including scheduling, CI/CD, secrets, environment management, hosted docs, metadata APIs, and observability. You can self-host this yourself or use **the dbt platform** (formerly dbt Cloud).

## Timeline and Naming Changes (2025 to 2026)

Because documentation, blog posts, and job descriptions still mix old and new terminology, knowing the sequence of changes clears up the ambiguity immediately:

- **May 2025**: dbt Labs unveiled the Rust-based **dbt Fusion engine** (built on technology from its SDF Labs acquisition) under the source-available ELv2 license and began shifting "dbt Cloud" toward **the dbt platform**.
- **October 2025**: **MetricFlow** (the engine powering the Semantic Layer) was relicensed to Apache 2.0, and Fivetran announced a merger with dbt Labs.
- **June 1, 2026**: Fivetran and dbt Labs closed their merger. On the same day, dbt Labs dropped ELv2, moved the core Rust runtime into Apache 2.0 as **dbt Core v2.0 (alpha)**, and ended the split between two separate engine codebases.
- **September 14 to 16, 2026**: **dbt v2.0** reached General Availability (GA) at dbt Summit 2026, finalizing the current naming.

| Former Name | Current Name | Package / Distribution | License |
| :--- | :--- | :--- | :--- |
| dbt Core (1.x) | **dbt v1** | `dbt-core` + `dbt-<adapter>` | Apache 2.0 |
| dbt Fusion engine | **dbt** (or **dbt v2**) | `dbt` (default install) | dbt Product Licensing Agreement (free to use, proprietary) |
| dbt Core v2 (alpha) | **dbt OSS** | `dbt-oss` | Apache 2.0 |
| dbt Cloud | **the dbt platform** | Managed SaaS service | Commercial subscription + usage tiers |

> [!Important]
> **The "dbt Core" name is retired for v2**: For v2 releases, dbt Labs dropped the "dbt Core" label completely. The Python 1.x line is **dbt v1**, the full free Rust distribution is simply **dbt** (or **dbt v2**), and the Apache 2.0 Rust subset is **dbt OSS**.

## dbt v1: The Original Python Engine

**dbt v1** is the classic Python-based engine (`dbt-core` 1.x) that defined analytics engineering starting in 2016 and stabilized with v1.0 in December 2021. As of late 2026, **v1.12** is the main active release line, with active support running through **July 15, 2027**.

### How v1 Works Internally

- **Python runtime + plugin adapters**: You install `dbt-core` alongside a separate warehouse adapter package such as `dbt-databricks` or `dbt-snowflake`. Adapters coordinate through `dbt-adapters` and have independent version numbers.
- **Just-in-time (JIT) string templating**: v1 renders Jinja templates into raw SQL strings. It does not parse your warehouse's SQL dialect or column schema itself.
- **Warehouse-dependent error detection**: Because v1 treats `SELECT` queries as opaque text, typos in column names, SQL syntax mistakes, and type mismatches fail only after sending queries to Databricks or Snowflake and spending compute.

### Why Teams Still Run v1

- **Broad community adapter ecosystem**: Niche or custom community adapters (beyond the core warehouses) and plugins such as `dbt-loom` still target Python v1.
- **Mature legacy compatibility**: Older YAML habits, relaxed configs, and unmaintained third-party packages may run on v1 without cleanup.
- **Familiar Python deployment**: Existing Airflow, Dagster, GitHub Actions, and Docker pipelines already pin `dbt-core` and Python adapter wheels.

## dbt v2: The Rust Engine (Formerly Fusion)

**dbt v2** replaces the Python execution runtime with a ground-up rewrite in **Rust**, originally launched as the **dbt Fusion engine**. Both the full `dbt` distribution and `dbt OSS` run on this shared Rust foundation.

### Key Architectural Shifts in v2

- **Single native binary**: Prebuilt binaries ship for macOS, Linux, and Windows with no Python runtime overhead.
- **ADBC warehouse drivers**: Instead of installing separate Python `dbt-<adapter>` packages, v2 embeds supported warehouse connectors using **ADBC** (Arrow Database Connectivity) drivers.
- **Ahead-of-time (AOT) SQL comprehension**: Incorporating SDF Labs compiler technology, v2 parses dialect-specific SQL into an *internal representation (IR)* before touching the warehouse.
- **Local static validation**: With `static_analysis: strict`, the engine catches syntax errors, nonexistent columns, invalid references, and data type mismatches locally in milliseconds.
- **Built-in Language Server**: Powers the official **dbt VS Code extension** with inline diagnostics, autocomplete, compiled SQL previews, CTE previews, and interactive **column-level lineage**.
- **Batch testing and local unit tests**: v2 executes batch testing (GA) to reduce query count per run and supports local unit tests (Alpha) without round-tripping to a cloud warehouse.
- **Stricter language specification**: Silent YAML typos (for example, `desciptin` instead of `description`) and deprecated patterns that v1 ignored or warned on now fail loudly at parse time.

### v1 (Python) vs v2 (Rust) Comparison

| Dimension | dbt v1 (Python) | dbt v2 (Rust) |
| :--- | :--- | :--- |
| **Implementation language** | Python | Rust (SDF Labs compiler tech) |
| **Installation model** | `dbt-core` + separate `dbt-<adapter>` | Single binary (`dbt` or `dbt-oss`) with built-in drivers |
| **Warehouse connectivity** | Python client libraries per adapter | ADBC drivers |
| **SQL compilation model** | JIT Jinja string substitution | AOT dialect-native semantic compiler |
| **Parse and compile speed** | Slower on large DAGs (cold parse) | Much faster (benchmarks show 5x to 30x depending on workload) |
| **Syntax and column errors** | Caught at runtime by warehouse | Caught locally before querying warehouse |
| **Lineage depth** | Model-level lineage | Model-level and column-level lineage |
| **YAML validation** | Permissive; silent ignores common | Strict language spec; rejects typos and deprecations |
| **Adapter coverage (late 2026)** | Broadest (official + community) | GA: Snowflake, Databricks, BigQuery, Redshift, DuckDB; Beta: Spark, ClickHouse |
| **Support window** | v1.12 active support through July 15, 2027 | Active primary engine for new capabilities |

### dbt vs dbt OSS: Same Rust Engine, Two Distributions

Confusion often arises because v2 ships as two distinct installable packages sharing the same Rust engine:

- **`dbt` (proprietary build, free to use)**: The default recommended CLI. Extends the open-source core with proprietary components including a built-in high-performance SQL linter and seamless hooks into dbt platform features (such as dbt State) when you log in.
- **`dbt OSS` (`dbt-oss`, Apache 2.0)**: Contains strictly the Apache 2.0 open-source subset of the Rust engine. Choose this when organizational policy mandates an Apache 2.0 binary or when building custom tooling on top of the open-source codebase.

> [!Tip]
> **Avoid package collisions in one environment**: `dbt` and `dbt-oss` cannot share the same Python virtual environment. Keep them in separate environments, and use the built-in `dbtf` alias when running v2 side by side with a v1 installation on the same machine.

## The dbt Platform (Formerly dbt Cloud)

**the dbt platform** is the managed SaaS environment built around the dbt v1 and v2 engines. You pay for someone else to host, secure, integrate, and govern the workflows surrounding your dbt project.

### Core Platform Capabilities

- **Development surfaces**: Browser-based Studio IDE, native integration with the official **dbt VS Code extension**, and **dbt Wizard Desktop** (Public Beta) for isolated, parallel AI-assisted development.
- **Orchestration and CI**: Managed job scheduling, environment isolation, Slim CI on pull requests, run history, and alerting.
- **dbt State**: Tracks code diffs (ignoring comments and whitespace) and real-time data freshness with lag tolerance so runs skip or clone unchanged models to cut warehouse spend. Available locally, on the dbt platform, and with external orchestrators (includes a free monthly allowance of 1,000 daily active target tables before metered billing at $0.094 per table).
- **Semantic Layer**: Centralized metric definitions powered by **MetricFlow** (Apache 2.0) exposed through APIs to BI tools and AI assistants.
- **dbt Mesh**: Native multi-project architecture supporting cross-project `ref('project', 'model')` dependencies, contracts, and governance across teams.
- **dbt Catalog**: Hosted documentation, column-level lineage, model query history (available on Databricks and Redshift), and metadata APIs.
- **AI and BI integrations**: **dbt MCP** (Model Context Protocol server integrations for Claude, ChatGPT, Cursor, Databricks, and Snowflake) and **dbt Charts**.
- **Enterprise security**: RBAC, SSO, SCIM, and self-serve PrivateLink support for Databricks, Snowflake, and Redshift on AWS.

### Self-Hosted CLI vs the dbt Platform

| Dimension | Self-Hosted (dbt v1, v2, or dbt OSS) | the dbt Platform (SaaS) |
| :--- | :--- | :--- |
| **Engine cost** | Free to run in production | Included in plan tiers |
| **Scheduling and CI/CD** | You build and operate (GitHub Actions, Airflow, Dagster, Prefect, Lakeflow Jobs) | Built-in managed scheduler and Slim CI |
| **Secrets and environments** | Managed in your cloud vault or orchestrator | Managed inside platform UI and RBAC |
| **Developer IDE** | Local VS Code + official dbt extension | Browser IDE + VS Code integration |
| **Cross-project Mesh and Catalog** | Requires custom setup (e.g., `dbt-loom` on v1 only) | Native managed features (tier-dependent) |
| **Semantic Layer APIs** | Self-host MetricFlow separately | Hosted API and BI connectors |
| **Pricing model** | Infra and engineering time + optional dbt State usage | Seat-based tiers (Starter capped at 5 seats / 1 project, then Enterprise) + metered extras |

## Licensing Overview

Because licensing changed between May 2025 and September 2026, verify which exact artifact your legal and security teams are evaluating:

| Component | License | Commercial / Self-Hosted Use |
| :--- | :--- | :--- |
| **dbt v1 (`dbt-core`)** | Apache 2.0 | Free, fully open source, unrestricted |
| **dbt OSS (`dbt-oss`)** | Apache 2.0 | Free, fully open source Rust engine subset |
| **dbt v2 (`dbt` binary)** | dbt Product Licensing Agreement | Free for internal and production use; proprietary |
| **dbt VS Code extension** | dbt Product Licensing Agreement | Free with no user count limit |
| **MetricFlow** | Apache 2.0 (since Oct 2025) | Free, fully open source |
| **the dbt platform** | Commercial SaaS agreement | Paid plans (Developer free tier, Starter, Enterprise) |

> [!Important]
> **ELv2 is no longer used**: Earlier 2025 blog posts describe Fusion as Elastic License 2.0 (ELv2). In June 2026, dbt Labs retired ELv2 in favor of Apache 2.0 for the core Rust runtime (`dbt OSS`) and the dbt Product Licensing Agreement for the full `dbt` binary and VS Code extension.

## Installation, Coexistence, and Migration Commands

Check which engine and distribution are active before running CI jobs or migrating a project:

```bash
# Legacy dbt v1 (Python) with Databricks adapter
pip install dbt-core dbt-databricks

# dbt v2 (Rust, full free distribution) via official shell installer
curl -fsSL https://public.cdn.getdbt.com/fs/install/install.sh | sh -s -- --update

# Alternative: install dbt v2 or dbt OSS via pip (use separate virtual environments)
pip install dbt       # Full proprietary v2 binary
pip install dbt-oss   # Apache 2.0 v2 subset

# Verify exact distribution and version
dbt --version

# Run v2 explicitly alongside v1 using the built-in alias
dbtf --version
dbtf compile --target dev
```

### Preparing a v1 Project for v2

Because v2 enforces a stricter language specification, test compatibility gradually before switching production:

1. Upgrade your Python project to **dbt v1.12+** and resolve all deprecation warnings.
2. Validate against the v2 parser directly inside v1:

```bash
dbt parse --use-v2-parser
```

3. Use **`dbt-autofix`** (standalone CLI or built into the VS Code extension) to automatically repair deprecated YAML keys and mechanical syntax issues.
4. Confirm that your warehouse adapter (for Databricks, GA in v2) and all external dbt packages (such as `dbt_utils`) are Fusion/v2-compatible.
5. Run `dbt compile` and compare compiled SQL and row counts between v1 and v2 side by side (`state:modified` and `--defer` work across mixed v1/v2 environments).

## Choosing the Right Setup

- **Starting a new Databricks, Snowflake, BigQuery, Redshift, or DuckDB project**: Start directly on **dbt v2** (`dbt` or `dbt-oss` if Apache 2.0 is required) paired with the official VS Code extension.
- **Running an existing large v1 project on Databricks**: Keep v1.12 running safely in production while testing a branch with `--use-v2-parser`, `dbt-autofix`, and `dbtf` in dev.
- **Using niche community adapters or `dbt-loom`**: Stay on **dbt v1** until v2 adds native support or you adopt an alternative multi-project approach.
- **Deciding between self-hosted and the dbt platform**: Self-host on GitHub Actions, Airflow, Dagster, or Databricks Lakeflow Jobs if you want maximum control and already own orchestration and secrets; choose **the dbt platform** if you want turnkey Slim CI, managed Semantic Layer APIs, dbt Mesh, dbt Catalog, and enterprise governance out of the box.

## Key Takeaways

- **Separate authoring, engine, and platform**: Your SQL/YAML models stay largely consistent while you independently pick the engine (**v1 Python** vs **v2 Rust**) and hosting model (self-hosted vs **the dbt platform**).
- **dbt v2 unifies the Rust rewrite**: Released GA in September 2026, v2 ships as a single native binary with ADBC drivers, ahead-of-time SQL comprehension, column-level lineage, and strict YAML validation.
- **Two v2 distributions share one Rust engine**: **`dbt`** is free and proprietary (adding the built-in SQL linter and platform integrations), while **`dbt OSS`** (`dbt-oss`) is the Apache 2.0 open-source subset.
- **dbt v1 remains supported during transition**: `dbt-core` 1.12 stays in active support through July 15, 2027, giving teams time to clear deprecations and verify packages before cutting over.
- **the dbt platform wraps the engine in SaaS operations**: It provides managed scheduling, CI/CD, dbt State, dbt Catalog, dbt Mesh, Semantic Layer APIs, and AI tooling (dbt MCP, Wizard Desktop, Charts), priced by seats plus metered usage.

> [!Tip]
> **De-risk migration with side-by-side validation**: Run `dbt parse --use-v2-parser` on dbt v1.12 first, clear mechanical issues with `dbt-autofix`, and invoke v2 with `dbtf` in development before changing any production scheduler.
