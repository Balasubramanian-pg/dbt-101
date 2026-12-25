# Orchestration: Lakeflow Jobs vs the dbt Platform

Running `dbt build` from a laptop stops scaling the moment a team relies on dashboards every morning. Production dbt needs a **scheduler and orchestrator** to trigger runs right after ingestion completes, manage retries and alerts, isolate credentials with Service Principals, archive `manifest.json`, and coordinate upstream or downstream tasks. On Databricks, teams usually choose between **Databricks Lakeflow Jobs** (formerly Workflows), **the dbt platform** (formerly dbt Cloud), or an external orchestrator such as Airflow or Dagster.

## Orchestration Options Side by Side

| Dimension | Databricks Lakeflow Jobs (`dbt` task) | the dbt Platform (SaaS Jobs) | External (Airflow / Dagster / Prefect) |
| :--- | :--- | :--- | :--- |
| **Extra software license** | **None** (runs free dbt v1 / v2 / OSS on Databricks compute) | Paid seat tiers + metered usage | Open-source or managed orchestrator fee |
| **Where dbt CLI executes** | Databricks Serverless compute (or single-node job cluster) | Managed dbt platform runners | Your Kubernetes / VM / cloud runner |
| **Where SQL executes** | Serverless or Pro SQL Warehouse | Your Databricks SQL Warehouse | Your Databricks SQL Warehouse |
| **End-to-end multi-task DAG** | **Native** (Auto Loader -> dbt -> ML -> AI/BI Dashboard) | Focused on dbt (API/job chaining for others) | **Strongest** across many non-Databricks tools |
| **Slim CI on Pull Requests** | Build in GitHub Actions / GitLab CI + save `manifest.json` | **Built-in** CI jobs & Merge jobs | Build in CI + orchestrator |
| **Built-in Catalog / Semantic Layer / Mesh** | Use Unity Catalog + UC Metric Views / DIY | **Native** turnkey UI & APIs | DIY / separate tooling |
| **Best fit** | Databricks-centric teams wanting zero extra SaaS fee | Teams wanting managed IDE, Slim CI, Mesh, or Semantic Layer | Multi-cloud / multi-vendor data stacks |

## Option 1: Databricks Lakeflow Jobs

In June 2025, Databricks renamed *Workflows / Jobs* to **Lakeflow Jobs** (and Asset Bundles evolved into *Declarative Automation Bundles*, configured in `databricks.yml`). Lakeflow Jobs offers **two** native dbt task types:

### A. The `dbt` Task (Runs dbt Directly on Databricks)

The native **`dbt` task** executes your Git-hosted (or workspace-folder) dbt project right inside Databricks:

- **No extra SaaS fee**: Executes free dbt CLI commands (`dbt deps`, `dbt build`, `dbt freshness`) on **Serverless compute for jobs** (recommended) or a single-node classic job cluster.
- **SQL Warehouse execution**: Runs all generated SQL against your chosen **Serverless or Pro SQL Warehouse**.
- **Automatic artifact archiving**: Captures logs, `manifest.json`, `run_results.json`, and configs after every run.
- **Unified workflow DAG**: Chain Auto Loader ingestion, Lakeflow pipelines, dbt transformations, Python ML tasks, and AI/BI Dashboard refreshes inside one job with per-task retries and Slack/email/PagerDuty alerts.
- **Least-privilege identity**: Set **Run As** to your Production **Service Principal** (granting `CAN USE` on the SQL Warehouse plus required Unity Catalog privileges).
- **dbt v2 note**: Native task templates default to `dbt-databricks` 1.x; teams running **dbt v2** can install `dbt==2.0.x` in the serverless environment's dependent libraries while full default UI integration rolls out.

### Declarative Job Example (`databricks.yml`)

Define your Lakeflow Job as code in Git so `dev` and `prod` promote identically:

```yaml
# databricks.yml
bundle:
  name: analytics_dbt_pipeline

targets:
  dev:
    mode: development
    variables:
      warehouse_id: "dev_warehouse_id"
      dbt_catalog: "dev"
      dbt_schema: "analytics_alice"
  prod:
    mode: production
    run_as:
      service_principal_name: "sp-dbt-prod"
    variables:
      warehouse_id: "prod_warehouse_id"
      dbt_catalog: "prod"
      dbt_schema: "core"

resources:
  jobs:
    nightly_finance_dbt:
      name: "Nightly Finance ELT (${bundle.target})"
      schedule:
        quartz_cron_expression: "0 0 6 * * ?"
        timezone_id: "UTC"
      tasks:
        - task_key: dbt_build_finance
          dbt_task:
            project_directory: "."
            commands:
              - "dbt deps"
              - "dbt freshness --select source:raw_stripe"
              - "dbt build --select +tag:finance --target ${bundle.target}"
            warehouse_id: ${var.warehouse_id}
            catalog: ${var.dbt_catalog}
            schema: ${var.dbt_schema}
          libraries:
            - pypi:
                package: "dbt-databricks>=1.12.0,<2.0.0"
      email_notifications:
        on_failure:
          - data-oncall@company.com
```

### B. The `dbt platform` Task (Public Preview)

If your team builds inside **the dbt platform** yet wants Databricks Lakeflow Jobs to stay the single top-level orchestrator (for instance, right after a Databricks Auto Loader task finishes), use the **`dbt platform` task**. It connects through a Unity Catalog Connection using a scoped dbt **service account token** to trigger, retry, and monitor existing dbt platform jobs directly from Databricks.

> [!Important]
> **Keep dev and prod SQL execution aligned**: Develop dbt models against a **SQL Warehouse** matching the runtime version used in production Lakeflow Jobs. Developing on a SQL Warehouse while running production on an older classic cluster can surface subtle SQL dialect and performance differences.

## Option 2: Jobs on the dbt Platform (Formerly dbt Cloud)

**the dbt platform** wraps scheduling, CI/CD, secrets, alerting, and observability around both **dbt v1** and **dbt v2**. It organizes automation into three specialized job types:

| Job Type | Trigger | What It Does |
| :--- | :--- | :--- |
| **Deploy job** | Schedule (cron/interval), job completion chain, API/webhook | Builds production tables, runs freshness, archives canonical `manifest.json`, triggers downstream exposure refreshes |
| **CI job** | Pull Request opened or updated | Creates ephemeral PR schema (`dbt_cloud_pr_*`), runs Slim CI (`state:modified+ --defer`) against prod state, cleans up schema on close |
| **Merge job** | Commit merged to `main` | Rebuilds merged changes immediately to keep production data and `manifest.json` current |

### Notable dbt Platform Capabilities (Late 2026)

- **State-aware orchestration & Efficient testing (dbt v2)**: Reuses unchanged model builds and compatible data tests (`unique`, `not_null`, `accepted_values`) inside deploy jobs to cut Databricks compute spend.
- **Git repository caching** (Enterprise+): Protects scheduled production jobs from temporary GitHub/GitLab outages.
- **Hybrid projects** (Enterprise+): Upload artifacts from external runners (like Lakeflow Jobs or Airflow) into the dbt platform for central **dbt Catalog** lineage and **dbt Mesh** visibility.

## Choosing Between Lakeflow Jobs and the dbt Platform

- **Choose Lakeflow Jobs (`dbt` task)** when your stack lives primarily on Databricks, engineers work happily in VS Code + Git, and you want zero extra SaaS licensing fees alongside native Unity Catalog / Auto Loader / AI/BI task chaining.
- **Choose the dbt platform** when many analysts collaborate in a browser Studio IDE, you want turnkey PR Slim CI and Merge jobs without writing GitHub Actions, or you rely on managed **dbt Mesh**, **Semantic Layer APIs**, and **dbt Catalog**.
- **Use a hybrid setup** (Lakeflow Jobs triggering the `dbt platform` task, or Airflow triggering either) when upstream ingestion finishes unpredictably and event-driven triggers beat time-based cron guesswork.

## Production Orchestration Best Practices

- **Trigger on completion, not hope**: Chain `dbt build` directly after ingestion completes (via task dependencies in Lakeflow Jobs, API triggers, or webhooks) rather than scheduling cron "30 minutes later" and hoping raw data landed.
- **Archive `manifest.json` after every successful `prod` run**: Slim CI (`--defer --state`) and `dbt clone` rely on a fresh production manifest stored in a predictable bucket, Volume, or platform artifact store.
- **Run `dbt freshness` explicitly**: Remember that `dbt build` skips freshness checks; include `dbt freshness` (or `dbt source freshness`) as an explicit command or task.
- **Configure failure alerts + targeted retries**: Route failures to Slack/PagerDuty with direct run links, and use `dbt retry` (or Lakeflow repair runs) after fixing transient warehouse hiccups instead of rebuilding healthy upstream tables from scratch.

> [!Tip]
> **Start simple with one clean `dbt build` task**: Avoid splitting every single dbt model into its own Lakeflow Job task unless you truly have independent SLAs or external tasks between them. Let dbt's own DAG scheduler and `threads` parallelize models efficiently on one Serverless SQL Warehouse, reserving separate Lakeflow tasks for distinct domains or non-dbt steps (ingestion, Python ML, dashboard refresh).

## Key Takeaways

- **Pick orchestration around your team and stack**: **Lakeflow Jobs** runs free dbt CLI directly inside Databricks alongside Auto Loader and notebooks; **the dbt platform** provides turnkey Deploy/CI/Merge jobs, browser IDE, dbt Catalog, Mesh, and Semantic Layer; external orchestrators tie multi-cloud systems together.
- **Know Databricks' two task types**: Use the **`dbt` task** to execute dbt code natively from Git on Serverless compute + SQL Warehouses, or the **`dbt platform` task** (Public Preview) to trigger existing platform jobs from a Databricks DAG.
- **Define jobs as code**: Store Lakeflow Jobs in **`databricks.yml`** (Declarative Automation Bundles) with `run_as` Service Principals so `dev` and `prod` promote cleanly.
- **Use event-driven triggers and explicit freshness**: Start `dbt build` when ingestion succeeds rather than guessing cron delays, run `dbt freshness` explicitly, and archive every successful production `manifest.json` for Slim CI.

> [!Tip]
> **Use Databricks Service Principal `run_as` everywhere in production**: Never tie scheduled Lakeflow Jobs or dbt platform service tokens to a personal developer account. A departing employee's deactivated account will immediately break nightly revenue pipelines.
