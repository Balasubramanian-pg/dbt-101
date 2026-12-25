# Incremental Strategies on Databricks

Every incremental model needs two decisions: *which* rows to read (usually controlled by `is_incremental()` or `event_time`), and *how* Databricks writes those rows into the existing Delta table. The **`incremental_strategy`** config controls that write mechanism. `dbt-databricks` supports all six strategies: **`append`**, **`merge`**, **`replace_where`**, **`insert_overwrite`**, **`delete+insert`**, and **`microbatch`**.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Complete Strategy Comparison Matrix](<01. Complete Strategy Comparison Matrix.md>) | Complete Strategy Comparison Matrix | ~1 min |
| 02 | [`append`: Fast, Immutable Inserts](<02. append Fast, Immutable Inserts.md>) | `append`: Fast, Immutable Inserts | ~1 min |
| 03 | [`merge` (Default): Atomic Upserts on Delta Lake](<03. merge Default Atomic Upserts on Delta Lake.md>) | `merge` (Default): Atomic Upserts on Delta Lake | ~1 min |
| 04 | [`replace_where`: Atomic Window Replacement](<04. replace_where Atomic Window Replacement.md>) | `replace_where`: Atomic Window Replacement | ~1 min |
| 05 | [`insert_overwrite`: Whole-Partition Replacement & `delete+insert`: Key-Based Delete and Insert](<05. insert_overwrite Whole-Partition Replacement & delete+insert Key-Based Delete.md>) | `insert_overwrite`: Whole-Partition Replacement; `delete+insert`: Key-Based Delete and Insert | ~1 min |
| 06 | [`microbatch`: Time-Bounded Batch Processing](<06. microbatch Time-Bounded Batch Processing.md>) | `microbatch`: Time-Bounded Batch Processing | ~1 min |
| 07 | [Databricks Liquid Clustering Optimization Note to Key Takeaways](<07. Databricks Liquid Clustering Optimization Note to Key Takeaways.md>) | Databricks Liquid Clustering Optimization Note; Strategy Decision Quick Guide; Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [27. Strategies Append Merge Replace Where Insert Overwrite Microbatch.md](<27. Strategies Append Merge Replace Where Insert Overwrite Microbatch.md>).
