# Schema Changes and Full Refreshes

Incremental models stay fast precisely because they skip rebuilding the whole table on every run. The tradeoff appears whenever a model's SQL gains, removes, renames, or changes the type of a column. dbt controls how incremental tables evolve through **`on_schema_change`**, and handles full rebuilds through **`--full-refresh`** and the **`full_refresh`** config.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [The Four `on_schema_change` Modes](<01. The Four on_schema_change Modes.md>) | The Four `on_schema_change` Modes | ~1 min |
| 02 | [Databricks-Specific Schema Evolution Rules](<02. Databricks-Specific Schema Evolution Rules.md>) | Databricks-Specific Schema Evolution Rules | ~1 min |
| 03 | [Handling Renames Safely Without Breaking BI](<03. Handling Renames Safely Without Breaking BI.md>) | Handling Renames Safely Without Breaking BI | ~1 min |
| 04 | [`--full-refresh`: When to Run It and How to Guard Against It](<04. full-refresh When to Run It and How to Guard Against It.md>) | `--full-refresh`: When to Run It and How to Guard Against It | ~2 min |
| 05 | [Blue-Green / Safe Production Full Refresh Pattern](<05. Blue-Green Safe Production Full Refresh Pattern.md>) | Blue-Green / Safe Production Full Refresh Pattern | ~1 min |
| 06 | [Common Schema-Change Mistakes](<06. Common Schema-Change Mistakes.md>) | Common Schema-Change Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [28. Schema Changes And Full Refreshes.md](<28. Schema Changes And Full Refreshes.md>).
