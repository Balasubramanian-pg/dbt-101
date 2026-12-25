# Materializations: view, table, and ephemeral

A **materialization** tells dbt how to persist (or inline) a model's `SELECT` statement inside Databricks. Every dbt model defaults to `view` unless you override it in `dbt_project.yml`, YAML property files, or a `{{ config(...) }}` block. Choosing well among the three foundational materializations (**`view`**, **`table`**, and **`ephemeral`**) balances build speed, storage cost, query latency, and debuggability.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Side-by-Side Comparison](<01. Side-by-Side Comparison.md>) | Side-by-Side Comparison | ~1 min |
| 02 | [`view`: Zero Storage, Recomputed on Every Read](<02. view Zero Storage, Recomputed on Every Read.md>) | `view`: Zero Storage, Recomputed on Every Read | ~1 min |
| 03 | [`table`: Stored Data for Fast Reads](<03. table Stored Data for Fast Reads.md>) | `table`: Stored Data for Fast Reads | ~2 min |
| 04 | [`ephemeral`: Invisible CTE Helpers](<04. ephemeral Invisible CTE Helpers.md>) | `ephemeral`: Invisible CTE Helpers | ~1 min |
| 05 | [Configuring Materializations in `dbt_project.yml`](<05. Configuring Materializations in dbt_project.yml.md>) | Configuring Materializations in `dbt_project.yml` | ~1 min |
| 06 | [When to Switch Materializations & Preview: Specialized Databricks Materializations](<06. When to Switch Materializations & Preview Specialized Databricks.md>) | When to Switch Materializations; Preview: Specialized Databricks Materializations | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [11. Materializations View Table Ephemeral.md](<11. Materializations View Table Ephemeral.md>).
