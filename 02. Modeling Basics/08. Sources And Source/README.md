# Sources and source()

In dbt, **sources** declare the raw (Bronze) tables that external ingestion tools load into Databricks. Defining them once in YAML gives you three-level Unity Catalog resolution via `{{ source() }}`, root nodes inside your DAG, data quality tests on raw inputs, and automated **freshness** checks to catch broken ingestion pipelines before dashboards go stale.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Why Declare Sources Instead of Querying Raw Tables Directly](<01. Why Declare Sources Instead of Querying Raw Tables Directly.md>) | Why Declare Sources Instead of Querying Raw Tables Directly | ~1 min |
| 02 | [Declaring Sources in YAML on Databricks](<02. Declaring Sources in YAML on Databricks.md>) | Declaring Sources in YAML on Databricks | ~2 min |
| 03 | [Referencing Sources with `source()`](<03. Referencing Sources with source.md>) | Referencing Sources with `source()` | ~1 min |
| 04 | [Monitoring Ingestion SLAs with Source Freshness](<04. Monitoring Ingestion SLAs with Source Freshness.md>) | Monitoring Ingestion SLAs with Source Freshness | ~1 min |
| 05 | [Testing Raw Sources Safely & Databricks-Specific Source Patterns](<05. Testing Raw Sources Safely & Databricks-Specific Source Patterns.md>) | Testing Raw Sources Safely; Databricks-Specific Source Patterns | ~1 min |
| 06 | [Common Source Mistakes](<06. Common Source Mistakes.md>) | Common Source Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [08. Sources And Source.md](<08. Sources And Source.md>).
