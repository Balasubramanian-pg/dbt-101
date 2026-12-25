# Incremental Models and is_incremental()

Rebuilding a `table` model from scratch works cleanly at a few million rows, yet becomes slow and expensive once fact tables reach hundreds of millions or billions of rows. An **incremental model** solves this by building the full Delta table once and then transforming and writing **only new or changed rows** on every subsequent run, cutting Databricks compute time and DBU spend dramatically.

For example, in an October 2026 Databricks engineering case study, IFCO retired nightly full refreshes in favor of tuned dbt incremental models with liquid clustering and cut core job runtime by **over 60%**.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [When to Use `table` vs `incremental`](<01. When to Use table vs incremental.md>) | When to Use `table` vs `incremental` | ~1 min |
| 02 | [How `is_incremental()` Works](<02. How is_incremental Works.md>) | How `is_incremental()` Works | ~1 min |
| 03 | [Complete Incremental Model Example on Databricks](<03. Complete Incremental Model Example on Databricks.md>) | Complete Incremental Model Example on Databricks | ~1 min |
| 04 | [Late-Arriving Data and Safe Lookback Windows & Quick Map of Databricks Incremental Strategies](<04. Late-Arriving Data and Safe Lookback Windows & Quick Map of Databricks.md>) | Late-Arriving Data and Safe Lookback Windows; Quick Map of Databricks Incremental Strategies | ~1 min |
| 05 | [Handling Schema Changes and `--full-refresh`](<05. Handling Schema Changes and --full-refresh.md>) | Handling Schema Changes and `--full-refresh` | ~1 min |
| 06 | [Common Incremental Mistakes](<06. Common Incremental Mistakes.md>) | Common Incremental Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [26. Incremental Models And Is Incremental.md](<26. Incremental Models And Is Incremental.md>).
