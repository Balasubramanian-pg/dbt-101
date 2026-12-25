# Macros

A **macro** in dbt is a reusable Jinja function stored in a `.sql` file inside `macros/`. Whenever you catch yourself copy-pasting the same `CASE` expression, unit conversion, deduplication snippet, or Unity Catalog `GRANT` script across models, extract it into a macro so you maintain that logic in **one** place (DRY: *Don't Repeat Yourself*).

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Defining and Calling a Macro](<01. Defining and Calling a Macro.md>) | Defining and Calling a Macro | ~1 min |
| 02 | [Four Practical Macro Patterns on Databricks](<02. Four Practical Macro Patterns on Databricks.md>) | Four Practical Macro Patterns on Databricks | ~2 min |
| 03 | [Running Macros Standalone (`dbt run-operation`)](<03. Running Macros Standalone dbt run-operation.md>) | Running Macros Standalone (`dbt run-operation`) | ~1 min |
| 04 | [Macros vs Ephemeral Models vs UDFs vs Packages](<04. Macros vs Ephemeral Models vs UDFs vs Packages.md>) | Macros vs Ephemeral Models vs UDFs vs Packages | ~1 min |
| 05 | [Documenting and Debugging Macros](<05. Documenting and Debugging Macros.md>) | Documenting and Debugging Macros | ~1 min |
| 06 | [Common Macro Mistakes](<06. Common Macro Mistakes.md>) | Common Macro Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [22. Macros.md](<22. Macros.md>).
