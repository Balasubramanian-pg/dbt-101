# Source Freshness

**Freshness checks** monitor whether upstream raw tables (and, starting in **dbt v2**, models as well) received new data within your expected SLA. Data tests catch *bad* rows inside a table; freshness checks catch the silent failure where ingestion stops completely and dashboards serve yesterday's (or last week's) accurate-looking numbers.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Why Freshness Checks Matter & The Three Ways dbt Measures Freshness](<01. Why Freshness Checks Matter & The Three Ways dbt Measures Freshness.md>) | Why Freshness Checks Matter; The Three Ways dbt Measures Freshness | ~1 min |
| 02 | [Configuring Freshness in Modern YAML (v1.10+ and v2)](<02. Configuring Freshness in Modern YAML v1.10+ and v2.md>) | Configuring Freshness in Modern YAML (v1.10+ and v2) | ~1 min |
| 03 | [Commands and JSON Artifacts (`freshness.json` vs `sources.json`)](<03. Commands and JSON Artifacts freshness.json vs sources.json.md>) | Commands and JSON Artifacts (`freshness.json` vs `sources.json`) | ~1 min |
| 04 | [Turning Freshness Into Cost Savings (State-Aware Runs)](<04. Turning Freshness Into Cost Savings State-Aware Runs.md>) | Turning Freshness Into Cost Savings (State-Aware Runs) | ~1 min |
| 05 | [Databricks Cost and Accuracy Best Practices](<05. Databricks Cost and Accuracy Best Practices.md>) | Databricks Cost and Accuracy Best Practices | ~1 min |
| 06 | [Common Freshness Mistakes](<06. Common Freshness Mistakes.md>) | Common Freshness Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [18. Source Freshness.md](<18. Source Freshness.md>).
