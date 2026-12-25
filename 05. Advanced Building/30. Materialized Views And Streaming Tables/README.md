# Materialized Views and Streaming Tables on Databricks

Standard dbt `table` and `incremental` models put *you* in charge of refresh logic (`is_incremental()`, watermarks, lookback windows, and `MERGE INTO`). On Databricks, **`materialized_view`** and **`streaming_table`** shift that burden to Databricks **Lakeflow** pipelines directly inside Unity Catalog: you write plain `SELECT` SQL, and Databricks manages incremental refresh tracking, file checkpointing, and optional automated scheduling automatically.

> [!Important]
> **Unity Catalog and Serverless SQL Warehouse required**: Both `materialized_view` and `streaming_table` require a **Unity Catalog-enabled** workspace running on a **Serverless SQL Warehouse** (they do not run on Hive metastore or Classic SQL Warehouses).

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Comparing `table`, `incremental`, `materialized_view`, and `streaming_table`](<01. Comparing table, incremental, materialized_view, and streaming_table.md>) | Comparing `table`, `incremental`, `materialized_view`, and `streaming_table` | ~1 min |
| 02 | [`materialized_view`: Automated Incremental Refresh for BI](<02. materialized_view Automated Incremental Refresh for BI.md>) | `materialized_view`: Automated Incremental Refresh for BI | ~1 min |
| 03 | [`streaming_table`: Checkpointed Incremental Ingestion in the DAG](<03. streaming_table Checkpointed Incremental Ingestion in the DAG.md>) | `streaming_table`: Checkpointed Incremental Ingestion in the DAG | ~1 min |
| 04 | [Automated Refresh Schedules (`schedule:` Config)](<04. Automated Refresh Schedules schedule Config.md>) | Automated Refresh Schedules (`schedule:` Config) | ~1 min |
| 05 | [Handling Config Drift (`on_configuration_change`)](<05. Handling Config Drift on_configuration_change.md>) | Handling Config Drift (`on_configuration_change`) | ~1 min |
| 06 | [Modern Lakehouse Pattern: Combining Both in One DAG](<06. Modern Lakehouse Pattern Combining Both in One DAG.md>) | Modern Lakehouse Pattern: Combining Both in One DAG | ~1 min |
| 07 | [Practical Gotchas and Best Practices & Key Takeaways](<07. Practical Gotchas and Best Practices & Key Takeaways.md>) | Practical Gotchas and Best Practices; Key Takeaways | ~2 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [30. Materialized Views And Streaming Tables.md](<30. Materialized Views And Streaming Tables.md>).
