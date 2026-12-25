# ref() and the DAG

The `ref()` function is the single most important building block in dbt. Every time you write `{{ ref('model_name') }}` instead of a hardcoded Databricks table name, dbt does two jobs at once: it resolves the right Unity Catalog table for the active environment (`dev`, `ci`, `prod`), and it registers a dependency edge inside your project's **DAG** (*Directed Acyclic Graph*).

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [What `ref()` Actually Does](<01. What ref Actually Does.md>) | What `ref()` Actually Does | ~1 min |
| 02 | [Every Form of `ref()` Syntax](<02. Every Form of ref Syntax.md>) | Every Form of `ref()` Syntax | ~1 min |
| 03 | [What the DAG Is](<03. What the DAG Is.md>) | What the DAG Is | ~1 min |
| 04 | [Hidden `ref()` Gotchas and Edge Cases](<04. Hidden ref Gotchas and Edge Cases.md>) | Hidden `ref()` Gotchas and Edge Cases | ~1 min |
| 05 | [Cross-Project `ref()` at Scale](<05. Cross-Project ref at Scale.md>) | Cross-Project `ref()` at Scale | ~1 min |
| 06 | [Inspecting the DAG and Lineage](<06. Inspecting the DAG and Lineage.md>) | Inspecting the DAG and Lineage | ~1 min |
| 07 | [Common `ref()` and DAG Mistakes & Key Takeaways](<07. Common ref and DAG Mistakes & Key Takeaways.md>) | Common `ref()` and DAG Mistakes; Key Takeaways | ~2 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [07. Ref And The DAG.md](<07. Ref And The DAG.md>).
