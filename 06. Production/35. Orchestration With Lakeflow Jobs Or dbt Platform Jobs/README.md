# Orchestration: Lakeflow Jobs vs the dbt Platform

Running `dbt build` from a laptop stops scaling the moment a team relies on dashboards every morning. Production dbt needs a **scheduler and orchestrator** to trigger runs right after ingestion completes, manage retries and alerts, isolate credentials with Service Principals, archive `manifest.json`, and coordinate upstream or downstream tasks. On Databricks, teams usually choose between **Databricks Lakeflow Jobs** (formerly Workflows), **the dbt platform** (formerly dbt Cloud), or an external orchestrator such as Airflow or Dagster.

## How to Study This Chapter

This chapter breaks the original guide into **6 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Orchestration Options Side by Side](<01. Orchestration Options Side by Side.md>) | Orchestration Options Side by Side | ~1 min |
| 02 | [Option 1: Databricks Lakeflow Jobs](<02. Option 1 Databricks Lakeflow Jobs.md>) | Option 1: Databricks Lakeflow Jobs | ~2 min |
| 03 | [Option 2: Jobs on the dbt Platform (Formerly dbt Cloud)](<03. Option 2 Jobs on the dbt Platform Formerly dbt Cloud.md>) | Option 2: Jobs on the dbt Platform (Formerly dbt Cloud) | ~1 min |
| 04 | [Choosing Between Lakeflow Jobs and the dbt Platform](<04. Choosing Between Lakeflow Jobs and the dbt Platform.md>) | Choosing Between Lakeflow Jobs and the dbt Platform | ~1 min |
| 05 | [Production Orchestration Best Practices](<05. Production Orchestration Best Practices.md>) | Production Orchestration Best Practices | ~1 min |
| 06 | [Key Takeaways](<06. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [35. Orchestration With Lakeflow Jobs Or dbt Platform Jobs.md](<35. Orchestration With Lakeflow Jobs Or dbt Platform Jobs.md>).
