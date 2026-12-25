# Performance and Cost: Threads, Warehouse Sizing, and Query History

Fast, affordable dbt pipelines on Databricks rarely come from randomly bumping a SQL Warehouse from `Small` to `2X-Large`. Follow a strict optimization order instead: **skip unnecessary work first**, **prune scanned bytes second**, **right-size your SQL Warehouse third**, and **tune `threads` fourth**. Combining dbt metadata (`run_results.json`, `query_tags`) with Databricks **`system.query.history`** turns every tuning decision into measurable engineering instead of guesswork.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [The Cost Optimization Hierarchy](<01. The Cost Optimization Hierarchy.md>) | The Cost Optimization Hierarchy | ~1 min |
| 02 | [Tuning `threads` in `profiles.yml`](<02. Tuning threads in profiles.yml.md>) | Tuning `threads` in `profiles.yml` | ~2 min |
| 03 | [Sizing and Configuring SQL Warehouses for dbt](<03. Sizing and Configuring SQL Warehouses for dbt.md>) | Sizing and Configuring SQL Warehouses for dbt | ~1 min |
| 04 | [Finding Bottlenecks With `query_tags` and `system.query.history`](<04. Finding Bottlenecks With query_tags and system.query.history.md>) | Finding Bottlenecks With `query_tags` and `system.query.history` | ~1 min |
| 05 | [Identifying Compile Bottlenecks vs Warehouse Bottlenecks](<05. Identifying Compile Bottlenecks vs Warehouse Bottlenecks.md>) | Identifying Compile Bottlenecks vs Warehouse Bottlenecks | ~1 min |
| 06 | [Practical Monthly FinOps Review Loop](<06. Practical Monthly FinOps Review Loop.md>) | Practical Monthly FinOps Review Loop | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [38. Performance And Cost Threads Warehouse Sizing Query History.md](<38. Performance And Cost Threads Warehouse Sizing Query History.md>).
