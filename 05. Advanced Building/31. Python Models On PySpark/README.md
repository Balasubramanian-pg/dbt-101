# Python Models on Databricks (PySpark)

dbt is SQL-first, yet some transformations (statistical modeling, ML inference, NLP, complex iterative scoring, or specialized Python libraries) are painful or impossible to express cleanly in SQL. **dbt Python models** (`.py` files inside `models/`) execute **PySpark** remotely on Databricks compute while staying fully wired into your dbt DAG, Unity Catalog lineage, `data_tests:`, and documentation. Python models on Databricks are supported in **both dbt v1 and dbt v2**.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [When to Use Python Models (and When to Stay in SQL)](<01. When to Use Python Models and When to Stay in SQL.md>) | When to Use Python Models (and When to Stay in SQL) | ~1 min |
| 02 | [Anatomy of a dbt Python Model on Databricks](<02. Anatomy of a dbt Python Model on Databricks.md>) | Anatomy of a dbt Python Model on Databricks | ~1 min |
| 03 | [Pairing Python Models With YAML Docs and SQL Tests](<03. Pairing Python Models With YAML Docs and SQL Tests.md>) | Pairing Python Models With YAML Docs and SQL Tests | ~1 min |
| 04 | [Compute Submission Methods on Databricks](<04. Compute Submission Methods on Databricks.md>) | Compute Submission Methods on Databricks | ~1 min |
| 05 | [PySpark vs pandas DataFrames (and `ANSI_MODE` Gotcha) & Python Models vs SQL Models: Key Differences](<05. PySpark vs pandas DataFrames and ANSI_MODE Gotcha & Python Models vs SQL Models.md>) | PySpark vs pandas DataFrames (and `ANSI_MODE` Gotcha); Python Models vs SQL Models: Key Differences | ~1 min |
| 06 | [Passing Project Variables (`var()`) Into Python & Inspecting and Running Python Models](<06. Passing Project Variables var Into Python & Inspecting and Running Python Models.md>) | Passing Project Variables (`var()`) Into Python; Inspecting and Running Python Models | ~1 min |
| 07 | [Common Python Model Mistakes & Key Takeaways](<07. Common Python Model Mistakes & Key Takeaways.md>) | Common Python Model Mistakes; Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [31. Python Models On PySpark.md](<31. Python Models On PySpark.md>).
