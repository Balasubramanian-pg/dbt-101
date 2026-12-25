# Semantic Layer and Metrics

Every data team eventually faces the same meeting: Finance, Sales, and Product show three different numbers for "monthly revenue" because each dashboard re-implemented `SUM`, refunds, and date filtering slightly differently. A **semantic layer** solves this by moving metric definitions **out of BI tools** and into Git-versioned YAML next to your Gold models—so every dashboard, spreadsheet, notebook, and AI agent asks for the metric by name and gets the exact same SQL computation.

On Databricks in late 2026, two complementary semantic technologies matter: the **dbt Semantic Layer (powered by MetricFlow)** and **Databricks Unity Catalog Metric Views**.

## How to Study This Chapter

This chapter breaks the original guide into **5 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [The dbt Semantic Layer and MetricFlow](<01. The dbt Semantic Layer and MetricFlow.md>) | The dbt Semantic Layer and MetricFlow | ~2 min |
| 02 | [Databricks Unity Catalog Metric Views (Native Lakehouse Option)](<02. Databricks Unity Catalog Metric Views Native Lakehouse Option.md>) | Databricks Unity Catalog Metric Views (Native Lakehouse Option) | ~1 min |
| 03 | [dbt Semantic Layer vs Databricks Unity Catalog Metric Views](<03. dbt Semantic Layer vs Databricks Unity Catalog Metric Views.md>) | dbt Semantic Layer vs Databricks Unity Catalog Metric Views | ~1 min |
| 04 | [Semantic Layers and AI Agents](<04. Semantic Layers and AI Agents.md>) | Semantic Layers and AI Agents | ~1 min |
| 05 | [Key Takeaways](<05. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~6 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [40. Semantic Layer And Metrics.md](<40. Semantic Layer And Metrics.md>).
